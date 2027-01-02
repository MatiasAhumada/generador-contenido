import { randomUUID } from "node:crypto";
import { ACTIVE_STATES, MAX_RUNNING_JOBS, MAX_ATTEMPTS, QUEUE_LOCK, SIGNAL_FOR_MESSAGES, SSE_BATCH_SIZE } from "@/constants/jobs.constant";
import type { Job, Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";
import { asJsonObject, type JsonObject } from "@/server/domain/json";
import { viewJob, type JobClaim } from "@/server/domain/job";
import { JobStopped, StageFailure } from "@/server/errors/job-errors";
import { ApiError } from "@/server/errors/api-error";

type Database = Prisma.TransactionClient;
export const PROJECT_BUSY = new ApiError(409, "PROJECT_BUSY", "El proyecto tiene un trabajo pendiente o en ejecución.");
export const JOB_KEY_CONFLICT = new ApiError(409, "JOB_KEY_CONFLICT", "La clave de operación ya corresponde a una solicitud distinta.");

export async function assertProjectIdle(database: Database, projectId: string): Promise<void> {
  const active = await database.job.findFirst({ where: { projectId, state: { in: [...ACTIVE_STATES] } }, select: { id: true } });
  if (active) throw PROJECT_BUSY;
}

export function findDedupe(database: Database, studioId: string, dedupeKey: string) {
  return database.job.findUnique({ where: { studioId_dedupeKey: { studioId, dedupeKey } } });
}

export function findActiveJobs(database: Database, projectId: string) {
  return database.job.findMany({ where: { projectId, state: { in: [...ACTIVE_STATES] } }, orderBy: { createdAt: "desc" } });
}

export async function appendEvent(
  database: Database, job: Job, event: "progreso" | "fin", changes: Prisma.JobUncheckedUpdateInput = {},
  extra: JsonObject = {},
): Promise<Job> {
  const updated = await database.job.update({
    where: { id: job.id }, data: { ...changes, sequence: { increment: 1 } },
  });
  const snapshot = JSON.stringify(viewJob(updated));
  const data = { ...asJsonObject(JSON.parse(snapshot)), ...extra };
  await database.jobEvent.create({ data: { jobId: job.id, sequence: updated.sequence, event, data } });
  return updated;
}

export async function insertJob(database: Database, input: Prisma.JobUncheckedCreateInput): Promise<Job> {
  const queued = await database.job.create({ data: input });
  return appendEvent(database, queued, "progreso");
}

export function getStudioJob(studioId: string, id: string): Promise<Job | null> {
  return getPrisma().job.findFirst({ where: { id, studioId } });
}

export function listStudioJobs(studioId: string, project?: string, active = false) {
  let state: Prisma.EnumJobStateFilter | undefined;
  if (active) state = { in: [...ACTIVE_STATES] };
  return getPrisma().job.findMany({
    where: { studioId, projectKey: project, state }, orderBy: { createdAt: "desc" }, take: 100,
  });
}

export function jobEvents(studioId: string, id: string, after: number) {
  return getPrisma().jobEvent.findMany({
    where: { jobId: id, sequence: { gt: after }, job: { studioId } },
    orderBy: { sequence: "asc" }, take: SSE_BATCH_SIZE,
  });
}

async function lockQueue(database: Database): Promise<void> {
  await database.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext(${QUEUE_LOCK}))`;
}

async function queueTime(database: Database): Promise<Date> {
  const [clock] = await database.$queryRaw<{ milliseconds: bigint }[]>`
    SELECT floor(extract(epoch from clock_timestamp()) * 1000)::bigint AS milliseconds`;
  return new Date(Number(clock.milliseconds));
}

export async function requireLease(database: Database, claim: JobClaim, allowCancel = false): Promise<Job> {
  const acquired = await database.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "Job"
    WHERE "id" = ${claim.id} AND "studioId" = ${claim.studioId} AND "state" = 'running'
      AND "leaseId" = ${claim.leaseId} AND "leaseUntil" > clock_timestamp()
    FOR UPDATE`;
  if (!acquired.length) throw new JobStopped();
  const job = await database.job.findUniqueOrThrow({ where: { id: claim.id } });
  if (job.cancelAt && !allowCancel) throw new JobStopped();
  return job;
}

export async function withLease<T>(claim: JobClaim, run: (database: Database, job: Job) => Promise<T>): Promise<T> {
  return getPrisma().$transaction(async (database) => run(database, await requireLease(database, claim)));
}

async function needsOperationReview(database: Database, jobId: string) {
  const operations = await database.jobOperation.findMany({
    where: { jobId, state: "uncertain" }, select: { key: true, provider: true, receipt: true },
  });
  return operations.some(operation => {
    // Only a known remote clip can be polled safely without another submission.
    const external = asJsonObject(asJsonObject(operation.receipt ?? {}).external ?? {});
    return operation.provider !== "openrouter" || !/^(hybrid|editorial):/.test(operation.key)
      || !external.id || !external.polling_url;
  });
}

async function expiredJobs(database: Database): Promise<void> {
  const expired = await database.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "Job" WHERE "state" = 'running' AND "leaseUntil" <= clock_timestamp()
    ORDER BY "leaseUntil" FOR UPDATE SKIP LOCKED LIMIT 20`;
  for (const row of expired) {
    const job = await database.job.findUniqueOrThrow({ where: { id: row.id } });
    await database.jobOperation.updateMany({
      where: { jobId: job.id, state: "inFlight" }, data: { state: "uncertain", resolvedAt: new Date() },
    });
    const unresolved = await needsOperationReview(database, job.id);
    const released = { leaseUntil: null, leaseId: null, heartbeatAt: null };
    if (unresolved) {
      await appendEvent(database, job, "fin", { ...released, state: "review", endedAt: new Date(), errorCode: "PROVIDER_UNCERTAIN", message: SIGNAL_FOR_MESSAGES.degraded });
    } else if (job.cancelAt) {
      await appendEvent(database, job, "fin", { ...released, state: "canceled", endedAt: new Date(), message: SIGNAL_FOR_MESSAGES.canceled });
    } else if (job.attempt >= MAX_ATTEMPTS) {
      await appendEvent(database, job, "fin", { ...released, state: "failed", endedAt: new Date(), errorCode: "ATTEMPTS_EXHAUSTED", message: SIGNAL_FOR_MESSAGES.exhausted });
    } else {
      await appendEvent(database, job, "progreso", { ...released, state: "queued", availableAt: await queueTime(database), message: SIGNAL_FOR_MESSAGES.retry });
    }
  }
}

export async function claimJob(leaseMs: number): Promise<JobClaim | null> {
  return getPrisma().$transaction(async (database) => {
    await lockQueue(database);
    await expiredJobs(database);
    const selected = await database.$queryRaw<{ id: string }[]>`
      SELECT candidate."id" FROM "Job" candidate
      WHERE candidate."state" = 'queued' AND candidate."availableAt" <= clock_timestamp()
        AND (SELECT count(*) FROM "Job" WHERE "state" = 'running') < ${MAX_RUNNING_JOBS}
        AND NOT EXISTS (
          SELECT 1 FROM "Job" active WHERE active."state" = 'running'
          AND ((candidate."usesVoice" AND active."usesVoice") OR (candidate."usesCodex" AND active."usesCodex")
            OR (candidate."usesImage" AND active."usesImage") OR ((candidate."usesRender" OR 'render' = ANY(candidate."steps"))
              AND (active."usesRender" OR 'render' = ANY(active."steps"))))
        )
      ORDER BY candidate."availableAt", candidate."createdAt", candidate."id"
      FOR UPDATE OF candidate SKIP LOCKED LIMIT 1`;
    if (!selected[0]) return null;
    const job = await database.job.findUniqueOrThrow({ where: { id: selected[0].id } });
    const leaseId = randomUUID();
    const now = await queueTime(database);
    await appendEvent(database, job, "progreso", {
      state: "running", startedAt: job.startedAt ?? now, heartbeatAt: now, leaseId,
      leaseUntil: new Date(now.getTime() + leaseMs), attempt: { increment: 1 }, message: SIGNAL_FOR_MESSAGES.running,
    });
    return { id: job.id, studioId: job.studioId, leaseId, kind: job.kind };
  });
}

export async function heartbeat(claim: JobClaim, leaseMs: number): Promise<boolean> {
  return getPrisma().$transaction(async (database) => {
    try {
      const job = await requireLease(database, claim);
      const now = await queueTime(database);
      await database.job.update({ where: { id: job.id }, data: { heartbeatAt: now, leaseUntil: new Date(now.getTime() + leaseMs) } });
      return true;
    } catch (error) {
      if (error instanceof JobStopped) return false;
      throw error;
    }
  });
}

export async function reportProgress(claim: JobClaim, phase: string, progress: number, message: string): Promise<void> {
  await withLease(claim, async (database, job) => {
    const observed = Math.max(job.progress, Math.min(9900, Math.round(progress)));
    if (job.phase === phase && job.progress === observed && job.message === message) return;
    await appendEvent(database, job, "progreso", { phase, progress: observed, message });
  });
}

export async function cancelJob(studioId: string, id: string) {
  return getPrisma().$transaction(async (database) => {
    const rows = await database.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "Job" WHERE "id" = ${id} AND "studioId" = ${studioId} FOR UPDATE`;
    if (!rows.length) return null;
    const job = await database.job.findUniqueOrThrow({ where: { id } });
    if (job.state === "queued") {
      const now = new Date();
      return { accepted: true, job: await appendEvent(database, job, "fin", {
        state: "canceled", cancelAt: now, endedAt: now, message: SIGNAL_FOR_MESSAGES.canceled,
      }) };
    }
    if (job.state === "running") {
      if (job.cancelAt) return { accepted: true, job };
      return { accepted: true, job: await appendEvent(database, job, "progreso", {
        cancelAt: new Date(), message: SIGNAL_FOR_MESSAGES.canceledRequested,
      }) };
    }
    return { accepted: false, job };
  });
}

export async function closeJob(claim: JobClaim, failure?: StageFailure): Promise<void> {
  await getPrisma().$transaction(async (database) => {
    let job: Job;
    try {
      job = await requireLease(database, claim, true);
    } catch (error) {
      if (error instanceof JobStopped) return;
      throw error;
    }
    await database.jobOperation.updateMany({
      where: { jobId: job.id, state: "inFlight" }, data: { state: "uncertain", resolvedAt: new Date() },
    });
    const unresolved = await needsOperationReview(database, job.id);
    const review = unresolved || failure?.code === "PROVIDER_RESULT_UNAVAILABLE";
    const finish = { leaseUntil: null, leaseId: null, heartbeatAt: null, endedAt: new Date() };
    if (review) {
      const errorCode = failure?.code === "PROVIDER_RESULT_UNAVAILABLE" ? failure.code : "PROVIDER_UNCERTAIN";
      await appendEvent(database, job, "fin", { ...finish, state: "review", errorCode, message: SIGNAL_FOR_MESSAGES.degraded });
    } else if (job.cancelAt) {
      await appendEvent(database, job, "fin", { ...finish, state: "canceled", message: SIGNAL_FOR_MESSAGES.canceled });
    } else if (failure) {
      await appendEvent(database, job, "fin", { ...finish, state: "failed", errorCode: failure.code, message: failure.message });
    } else {
      await appendEvent(database, job, "fin", { ...finish, state: "succeeded", progress: 10_000, message: SIGNAL_FOR_MESSAGES.succeeded });
    }
  });
}

export async function relinquishJob(claim: JobClaim): Promise<void> {
  await getPrisma().$transaction(async (database) => {
    let job: Job;
    try {
      job = await requireLease(database, claim, true);
    } catch (error) {
      if (error instanceof JobStopped) return;
      throw error;
    }
    const pending = await database.jobOperation.count({ where: { jobId: job.id, state: { in: ["inFlight", "uncertain"] } } });
    if (job.cancelAt || pending || job.attempt >= MAX_ATTEMPTS) {
      await database.job.update({ where: { id: job.id }, data: { leaseUntil: new Date(0) } });
      return;
    }
    await appendEvent(database, job, "progreso", {
      state: "queued", leaseId: null, leaseUntil: null, heartbeatAt: null, availableAt: await queueTime(database), message: SIGNAL_FOR_MESSAGES.retry,
    });
  });
}
