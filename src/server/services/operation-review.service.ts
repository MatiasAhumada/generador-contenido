import { lockSpending } from "@/server/repository/project-budget";
import { withFee } from "@/server/domain/spending";
import { createHash } from "node:crypto";
import { z } from "zod";
import type { JobOperation, Prisma } from "@/generated/prisma/client";
import { MAX_ATTEMPTS, SIGNAL_FOR_MESSAGES } from "@/constants/jobs.constant";
import { getPrisma } from "@/lib/prisma";
import { usdInput } from "@/server/domain/money";
import { ApiError } from "@/server/errors/api-error";
import { appendEvent } from "@/server/repository/job.repository";
import { readBlob, readRecoveryBlob } from "@/server/storage/media";
import { r2Configured, readImageByChecksum } from "@/server/storage/r2";

const operationReceipt = z.object({ checksum: z.string().regex(/^[a-f0-9]{64}$/), bytes: z.string().regex(/^\d+$/) });
const secretText = /(?:bearer\s+\S+|sk-[a-z0-9_-]{12,}|(?:api[_-]?key|password|secret)\s*[:=])/i;
const secretReference = /^(?:[A-Za-z0-9._:/-]{1,128})$/;
export const operationResolutionInput = z.object({
  resultado: z.enum(["cargo_confirmado", "rechazo_confirmado", "incierto"]),
  evidencia: z.string().trim().min(1).max(1000).refine((value) => !secretText.test(value)),
  referencia_proveedor: z.string().trim().regex(secretReference).refine((value) => !secretText.test(value)).optional(),
  monto_usd: usdInput.optional(),
  reintentar: z.boolean().default(false),
}).superRefine((value, context) => {
  if (value.resultado === "cargo_confirmado" && !value.monto_usd) {
    context.addIssue({ code: "custom", path: ["monto_usd"], message: "Indicá el importe confirmado por el proveedor." });
  }
  if (value.resultado !== "cargo_confirmado" && value.monto_usd) {
    context.addIssue({ code: "custom", path: ["monto_usd"], message: "El importe solo corresponde a un cargo confirmado." });
  }
  if (value.resultado !== "rechazo_confirmado" && value.reintentar) {
    context.addIssue({ code: "custom", path: ["reintentar"], message: "El reintento solo se admite después de confirmar el rechazo." });
  }
});

type ResolutionInput = {
  resultado: "cargo_confirmado" | "rechazo_confirmado" | "incierto";
  evidencia: string;
  referencia_proveedor?: string;
  monto_usd?: string;
  reintentar: boolean;
};
type OperationWithJob = JobOperation & { job: { id: string; studioId: string; projectId: string | null; projectKey: string;
  kind: string; state: string; attempt: number; cursor: number; steps: string[]; errorCode: string | null; cancelAt: Date | null } };
type Transaction = Prisma.TransactionClient;

const NOT_FOUND = new ApiError(404, "NOT_FOUND", "No existe la operación solicitada.");
const ALREADY_RESOLVED = new ApiError(409, "OPERATION_ALREADY_RESOLVED", "La operación ya tiene una resolución distinta.");
const REVIEW_REQUIRED = new ApiError(409, "OPERATION_NOT_IN_REVIEW", "La operación no está pendiente de revisión.");
const RETRY_NOT_ALLOWED = new ApiError(409, "OPERATION_RETRY_NOT_ALLOWED", "La política de esta operación no permite reintentarla.");

function providerFor(operation: Pick<JobOperation, "provider" | "key">): string {
  if (operation.provider) return operation.provider;
  if (operation.key.startsWith("image:")) return "openrouter";
  return "cartesia";
}

function stepFor(operation: Pick<JobOperation, "step" | "key">): string {
  if (operation.step) return operation.step;
  if (operation.key.startsWith("image:")) return "assets";
  return "voz";
}

async function storedResult(operation: OperationWithJob): Promise<boolean> {
  const parsed = operationReceipt.safeParse(operation.receipt);
  if (!parsed.success) return false;
  const checksum = parsed.data.checksum;
  const bytes = BigInt(parsed.data.bytes);
  const recovery = await readRecoveryBlob(checksum, bytes).catch(() => null);
  if (recovery) return true;
  if (stepFor(operation) === "assets" && providerFor(operation) === "openrouter") {
    try {
      if (r2Configured()) {
        const remote = await readImageByChecksum(operation.job.studioId, checksum, AbortSignal.timeout(45_000));
        if (BigInt(remote.byteLength) === bytes) return true;
      }
    } catch {}
  }
  const local = await readBlob(checksum).catch(() => null);
  if (!local || BigInt(local.byteLength) !== bytes) return false;
  return createHash("sha256").update(local).digest("hex") === checksum;
}

function publicOperation(operation: OperationWithJob, resultAvailable: boolean) {
  return {
    trabajo_id: operation.job.id,
    operacion: operation.key,
    proyecto: operation.job.projectKey,
    trabajo: operation.job.kind,
    estado_trabajo: operation.job.state,
    codigo_error: operation.job.errorCode,
    intento: operation.attempt,
    estado: operation.state,
    proveedor: providerFor(operation),
    paso: stepFor(operation),
    unidad: operation.unit ?? operation.key,
    modelo: operation.model ?? "no_disponible",
    reservado_usd: operation.amountUsd.toFixed(8),
    resultado_disponible: resultAvailable,
    fecha: operation.createdAt,
  };
}

async function findOperation(studioId: string, jobId: string, key: string): Promise<OperationWithJob> {
  const operation = await getPrisma().jobOperation.findFirst({
    where: { jobId, key, job: { studioId } }, include: { job: { select: {
      id: true, studioId: true, projectId: true, projectKey: true, kind: true, state: true,
      attempt: true, cursor: true, steps: true, errorCode: true, cancelAt: true,
    } } },
  });
  if (!operation) throw NOT_FOUND;
  return operation;
}

export async function reviewOperations(studioId: string, project?: string) {
  const operations = await getPrisma().jobOperation.findMany({
    where: { job: { studioId, state: "review", projectKey: project }, OR: [
      { state: "uncertain" },
      { state: "completed", resolutions: { some: { outcome: "cargo_confirmado", resultAvailable: false } } },
    ] },
    include: { job: { select: {
      id: true, studioId: true, projectId: true, projectKey: true, kind: true, state: true,
      attempt: true, cursor: true, steps: true, errorCode: true, cancelAt: true,
    } } },
    orderBy: [{ createdAt: "asc" }, { key: "asc" }], take: 100,
  });
  const rows = await Promise.all(operations.map(async (operation) => ({
    ...publicOperation(operation, await storedResult(operation)),
  })));
  return { operaciones: rows, total: rows.length };
}

export async function operationState(studioId: string, jobId: string, key: string) {
  const operation = await findOperation(studioId, jobId, key);
  const [resultAvailable, resolutions] = await Promise.all([
    storedResult(operation),
    getPrisma().jobOperationResolution.findMany({ where: { jobId, operationKey: key }, orderBy: { createdAt: "asc" },
      include: { actor: { select: { id: true, username: true } } } }),
  ]);
  return { ...publicOperation(operation, resultAvailable), resoluciones: resolutions.map((resolution) => ({
    resultado: resolution.outcome, evidencia: resolution.evidence, referencia_proveedor: resolution.providerReference,
    monto_usd: resolution.amountUsd?.toFixed(8) ?? null, reintentar: resolution.reattempt,
    resultado_disponible: resolution.resultAvailable, operador: resolution.actor?.username ?? null, fecha: resolution.createdAt,
  })) };
}

function requestFingerprint(input: ResolutionInput): string {
  return createHash("sha256").update(JSON.stringify({
    resultado: input.resultado, evidencia: input.evidencia, referencia: input.referencia_proveedor,
    monto: input.monto_usd, reintentar: input.reintentar,
  })).digest("hex");
}

async function lockOperation(database: Transaction, studioId: string, jobId: string, key: string): Promise<OperationWithJob> {
  const lockedJob = await database.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "Job" WHERE "id" = ${jobId} AND "studioId" = ${studioId} FOR UPDATE`;
  if (!lockedJob.length) throw NOT_FOUND;
  const lockedOperation = await database.$queryRaw<{ jobId: string }[]>`
    SELECT "jobId" FROM "JobOperation" WHERE "jobId" = ${jobId} AND "key" = ${key} FOR UPDATE`;
  if (!lockedOperation.length) throw NOT_FOUND;
  const operation = await database.jobOperation.findUnique({ where: { jobId_key: { jobId, key } }, include: { job: true } });
  if (!operation || operation.job.studioId !== studioId) throw NOT_FOUND;
  return operation;
}

async function costEvent(database: Transaction, operation: OperationWithJob, amount: string): Promise<void> {
  if (!operation.job.projectId) throw REVIEW_REQUIRED;
  const provider = providerFor(operation);
  const step = stepFor(operation);
  const eventKey = `${operation.job.id}:${operation.key}`;
  await database.costEvent.upsert({ where: { operationKey: eventKey },
    create: { studioId: operation.job.studioId, projectId: operation.job.projectId, projectKey: operation.job.projectKey,
      operationKey: eventKey, provider, model: operation.model ?? "no_disponible", step, unit: operation.unit ?? operation.key,
      characters: operation.characters, amountUsd: amount, simulated: false },
    update: { amountUsd: amount },
  });
}

async function unresolvedCount(database: Transaction, jobId: string): Promise<number> {
  return database.jobOperation.count({ where: { jobId, state: { in: ["inFlight", "uncertain"] } } });
}

function retryAllowed(operation: OperationWithJob, input: ResolutionInput): boolean {
  if (!input.reintentar) return true;
  const provider = providerFor(operation);
  return !operation.job.cancelAt && operation.attempt < MAX_ATTEMPTS &&
    (provider === "cartesia" || provider === "openrouter");
}

async function recordResolution(database: Transaction, operation: OperationWithJob, actorUserId: number,
  input: ResolutionInput, requestHash: string, resultAvailable: boolean) {
  await database.jobOperationResolution.create({ data: {
    jobId: operation.jobId, operationKey: operation.key, actorUserId, outcome: input.resultado,
    evidence: input.evidencia, providerReference: input.referencia_proveedor, amountUsd: input.monto_usd,
    reattempt: input.reintentar, resultAvailable, requestHash,
  } });
}

export async function resolveOperation(studioId: string, jobId: string, key: string, actorUserId: number, rawInput: unknown) {
  const input = operationResolutionInput.parse(rawInput);
  const requestHash = requestFingerprint(input);
  const snapshot = await findOperation(studioId, jobId, key);
  const resultAvailable = input.resultado === "cargo_confirmado" && await storedResult(snapshot);
  return getPrisma().$transaction(async (database) => {
    const operation = await lockOperation(database, studioId, jobId, key);
    const prior = await database.jobOperationResolution.findUnique({
      where: { jobId_operationKey_requestHash: { jobId, operationKey: key, requestHash } },
    });
    if (prior) return { ok: true, repetida: true, resultado_disponible: prior.resultAvailable };
    if (operation.job.state !== "review" || !["uncertain", "inFlight"].includes(operation.state)) throw ALREADY_RESOLVED;
    if (input.resultado === "incierto") {
      await recordResolution(database, operation, actorUserId, input, requestHash, false);
      return { ok: true, repetida: false, estado: "incierto", resultado_disponible: false };
    }
    if (input.resultado === "rechazo_confirmado") {
      if (!retryAllowed(operation, input)) throw RETRY_NOT_ALLOWED;
      const otherUnresolved = await database.jobOperation.count({
        where: { jobId, key: { not: key }, state: { in: ["inFlight", "uncertain"] } },
      });
      if (input.reintentar && otherUnresolved) throw REVIEW_REQUIRED;
      await database.jobOperation.update({ where: { jobId_key: { jobId, key } }, data: { state: "rejected", resolvedAt: new Date() } });
      await recordResolution(database, operation, actorUserId, input, requestHash, false);
      const pending = await unresolvedCount(database, jobId);
      if (!pending) {
        const current = await database.job.findUniqueOrThrow({ where: { id: jobId } });
        if (input.reintentar) {
          await appendEvent(database, current, "progreso", { state: "queued", errorCode: null, endedAt: null,
            availableAt: new Date(), message: SIGNAL_FOR_MESSAGES.retry });
        } else {
          await appendEvent(database, current, "fin", { state: "failed", endedAt: new Date(),
            errorCode: "PROVIDER_REJECTED_CONFIRMED", message: SIGNAL_FOR_MESSAGES.failed });
        }
      }
      return { ok: true, repetida: false, estado: "rechazado", reintentar: input.reintentar };
    }
    if (operation.simulated) throw new ApiError(409, "SIMULATED_OPERATION", "Una operación simulada no puede conciliase como un cargo real.");
    await lockSpending(database, studioId);
    const amount = input.monto_usd && withFee(input.monto_usd, operation.feeBps);
    if (!amount) throw new ApiError(400, "CHARGE_AMOUNT_REQUIRED", "Indicá el importe confirmado por el proveedor.");
    await costEvent(database, operation, amount);
    await database.jobOperation.update({ where: { jobId_key: { jobId, key } },
      data: { state: "completed", actualUsd: amount, amountUsd: amount, resolvedAt: new Date() } });
    await recordResolution(database, operation, actorUserId, input, requestHash, resultAvailable);
    const pending = await unresolvedCount(database, jobId);
    if (!pending) {
      const current = await database.job.findUniqueOrThrow({ where: { id: jobId } });
      if (resultAvailable) {
        await appendEvent(database, current, "progreso", { state: "queued", errorCode: null, endedAt: null,
          availableAt: new Date(), message: SIGNAL_FOR_MESSAGES.retry });
      } else {
        await appendEvent(database, current, "fin", { state: "failed", endedAt: new Date(),
          errorCode: "PROVIDER_RESULT_UNAVAILABLE", message: SIGNAL_FOR_MESSAGES.degraded });
      }
    }
    return { ok: true, repetida: false, estado: "cargo_confirmado", resultado_disponible: resultAvailable };
  });
}
