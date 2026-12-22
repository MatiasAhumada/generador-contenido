import { lockSpending } from "./project-budget";
import { withFee } from "@/server/domain/spending";
import { DEFAULT_SHORT_BUDGET_USD, projectBudgetPolicy } from "@/server/config/project-budget-grants";
import { Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";
import type { JobClaim } from "@/server/domain/job";
import { asJsonObject, type JsonObject } from "@/server/domain/json";
import { StageFailure } from "@/server/errors/job-errors";
import { withLease } from "./job.repository";

export const OPENROUTER_SHORT_CAP = DEFAULT_SHORT_BUDGET_USD;
export async function assertHybridBudget(database: Prisma.TransactionClient, projectId: string, _amount: string, retry: boolean, clips: boolean, simulated: boolean) {
  await database.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${`hybrid:${projectId}`}, 0))`;
  const rows = await database.jobOperation.findMany({ where: { provider: "openrouter", simulated, job: { projectId } } });
  if (clips) {
    const attempts = rows.filter((row) => row.key.startsWith("hybrid:"));
    if (retry && attempts.some((row) => row.key.endsWith(":retry"))) throw new StageFailure("HYBRID_RETRY_LIMIT", "El short ya usó su único reintento de clip.");
    if (!retry && attempts.filter((row) => !row.key.endsWith(":retry")).length >= 2) throw new StageFailure("HYBRID_CLIP_LIMIT", "El short ya usó sus dos tomas iniciales.");
  }
}

export async function hybridOperation(projectId: string, key: string) {
  return getPrisma().jobOperation.findFirst({ where: { key, provider: "openrouter", job: { projectId } }, orderBy: { createdAt: "asc" } });
}


export async function saveHybridReceipt(claim: JobClaim, key: string, receipt: JsonObject, completed = false, actual?: string) {
  return withLease(claim, async (database, job) => {
    const operation = await database.jobOperation.findFirstOrThrow({ where: { key, provider: "openrouter", job: { projectId: job.projectId } }, orderBy: { createdAt: "asc" } });
    if (operation.state === "completed") return;
    await lockSpending(database, job.studioId);
    if (actual != null) actual = withFee(actual, operation.feeBps);
    const data: Prisma.JobOperationUpdateInput = { receipt };
    if (completed) { data.state = "completed"; data.resolvedAt = new Date(); if (actual) { data.amountUsd = actual; data.actualUsd = actual; } }
    await database.jobOperation.update({ where: { jobId_key: { jobId: operation.jobId, key } }, data });
    if (completed) await database.costEvent.upsert({ where: { operationKey: `${operation.jobId}:${key}` }, update: {}, create: {
      studioId: job.studioId, projectId: job.projectId, projectKey: job.projectKey, operationKey: `${operation.jobId}:${key}`,
      provider: "openrouter", model: operation.model ?? "unknown", step: "assets", unit: operation.unit, amountUsd: actual ?? operation.amountUsd, simulated: operation.simulated, characters: 0,
    } });
  });
}

export async function hybridSpending(projectId: string) {
  const operations = await getPrisma().jobOperation.findMany({ where: { provider: "openrouter", job: { projectId }, state: { not: "rejected" } } });
  const project=await getPrisma().project.findUniqueOrThrow({where:{id:projectId},select:{id:true,studioId:true,publicId:true}});
  return { tope_usd: projectBudgetPolicy(project).limit, estimado_usd: operations.length && operations.every(row => asJsonObject(row.receipt ?? {}).costo_confirmado || asJsonObject(row.receipt ?? {}).estimado_usd != null || asJsonObject(asJsonObject(row.receipt ?? {}).quote ?? {}).totalUsd != null) ? operations.reduce((sum, row) => sum + Number(row.amountUsd), 0) : null,
    comprometido_usd: operations.reduce((sum, row) => sum + Number(row.amountUsd), 0),
    real_confirmado_usd: operations.filter((row) => !row.simulated && asJsonObject(row.receipt ?? {}).costo_confirmado).reduce((sum, row) => sum + Number(row.amountUsd), 0),
    pendientes: operations.filter((row) => ["inFlight", "uncertain"].includes(row.state) || (!row.simulated && !asJsonObject(row.receipt ?? {}).costo_confirmado)).length,
    reintentos: operations.filter((row) => row.key.endsWith(":retry")).length };
}
