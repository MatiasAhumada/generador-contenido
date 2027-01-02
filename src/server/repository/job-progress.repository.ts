import { z } from "zod";
import { getPrisma } from "@/lib/prisma";
import { BUDGET_STOPS, SIGNAL_FOR_MESSAGES } from "@/constants/jobs.constant";
import { asJsonObject } from "@/server/domain/json";
import { decimalUsd, usdMicros } from "@/server/domain/money";
import { viewJob } from "@/server/domain/job";
import { providerMode } from "@/server/config/worker";
import { stageRevision } from "@/server/worker/revision";
import { ApiError } from "@/server/errors/api-error";
import { appendEvent, assertProjectIdle } from "./job.repository";
import { assertReviewedOperations } from "./accounting.repository";
import { findProject } from "./project.repository";
import { writeStudio } from "./studio.repository";

const published = z.object({
  evento: z.enum(["paso_publicado", "revision_final"]), paso: z.string(),
  version: z.number().nullable(), huella: z.string().nullish(),
});

export async function jobProgress(studioId: string, id: string) {
  const job = await getPrisma().job.findFirst({
    where: { id, studioId },
    include: {
      observations: true,
      operations: { where: { state: { not: "rejected" } }, select: { step: true, state: true, amountUsd: true } },
      events: { where: { OR: ["paso_publicado", "revision_final"].map(event => ({ data: { path: ["evento"], equals: event } })) }, select: { data: true } },
    },
  });
  if (!job) return null;
  const versions = new Map(job.events.flatMap(event => {
    const result = published.safeParse(event.data);
    if (!result.success) return [];
    return [[result.data.paso, result.data] as const];
  }));
  const payload = asJsonObject(job.payload);
  const stages = job.steps.map((step, index) => {
    const observation = job.observations.find(row => row.step === step);
    const version = versions.get(step);
    let elapsed = observation?.elapsedMs ?? 0;
    let progress = 0;
    if (index < job.cursor) progress = 1;
    if (index === job.cursor && payload.stageCursor === index) {
      progress = Math.max(0, Math.min(0.99, job.progress * job.steps.length / 10000 - index));
      elapsed = Math.max(0, (job.endedAt?.getTime() ?? Date.now()) - Number(payload.stageStart));
    }
    let spent = 0n;
    let reserved = 0n;
    for (const operation of job.operations) {
      if (operation.step !== step) continue;
      const amount = usdMicros(operation.amountUsd.toFixed(8));
      if (operation.state === "completed") spent += amount;
      else reserved += amount;
    }
    return { paso: step, progreso: progress, tiempo_ms: elapsed, gasto_usd: decimalUsd(spent),
      reservado_usd: decimalUsd(reserved), version: version?.version ?? null, huella: version?.huella ?? null };
  });
  return { ...viewJob(job), etapas: stages };
}

export function resumeBudgetJob(studioId: string, id: string) {
  return writeStudio(studioId, async database => {
    const job = await database.job.findFirst({ where: { id, studioId } });
    if (!job) return null;
    if (job.state !== "failed" || !BUDGET_STOPS.includes(job.errorCode ?? "")) {
      throw new ApiError(409, "JOB_NOT_PAUSED", "El trabajo no está pausado por presupuesto.");
    }
    const project = await findProject(studioId, job.projectKey, database);
    const payload = asJsonObject(job.payload);
    if (payload.providerMode !== providerMode() || !project || project.id !== job.projectId || payload.stageCursor !== job.cursor ||
        payload.stageRevision !== stageRevision(project, job)) {
      throw new ApiError(409, "STAGE_CHANGED", "Las entradas cambiaron. Volvé a planificar los pasos pendientes.");
    }
    await assertProjectIdle(database, project.id);
    await assertReviewedOperations(database, project.id);
    const resumed = await appendEvent(database, job, "progreso", {
      state: "queued", errorCode: null, endedAt: null, availableAt: new Date(),
      message: SIGNAL_FOR_MESSAGES.retry, payload: { ...payload, stageStart: Date.now(), resumeAfter: job.sequence },
    });
    return viewJob(resumed);
  });
}
