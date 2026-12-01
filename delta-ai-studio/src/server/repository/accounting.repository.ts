import { z } from "zod";
import { Prisma, type Project } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";
import { asJsonObject, type JsonObject } from "@/server/domain/json";
import { decimalUsd, usdInput, usdMicros, voiceCost } from "@/server/domain/money";
import { type JobClaim } from "@/server/domain/job";
import { ApiError } from "@/server/errors/api-error";
import { StageFailure } from "@/server/errors/job-errors";
import { requireLease, withLease } from "./job.repository";
import { writeStudio } from "./studio.repository";

type Database = Prisma.TransactionClient;
type CostOperationMetadata = { provider: string; model: string; step: string; unit: string; characters: number };
export const BUDGET_EXCEEDED = new ApiError(409, "BUDGET_EXCEEDED", "El coste previsto supera el presupuesto del proyecto.");
export const NEEDS_REVIEW = new ApiError(409, "PROVIDER_UNCERTAIN", "Hay un consumo pendiente de revisión en el proyecto.");

const inputTariffs = z.object({
  tts: z.object({ usd_por_caracter: usdInput.refine((value) => Number(value) <= 1).nullable() }).loose().optional(),
  moneda: z.literal("USD").optional(),
  imagenes: z.record(z.string(), usdInput.refine((value) => Number(value) <= 10)).optional(),
}).loose();
const knownUsd = z.object({ usd: usdInput.nullish() }).loose();

export async function getTariff(database: Database, studioId: string): Promise<JsonObject> {
  const record = await database.studioTariff.findUnique({ where: { studioId } });
  return asJsonObject(record?.data ?? { moneda: "USD", tts: { proveedor: "cartesia", usd_por_caracter: null } });
}

export async function setTariff(studioId: string, input: unknown) {
  const data = asJsonObject(inputTariffs.parse(input));
  return writeStudio(studioId, async (database) => {
    const current = await getTariff(database, studioId);
    const previousVoice = asJsonObject(current.tts ?? {});
    const patchVoice = asJsonObject(data.tts ?? {});
    const updated = { ...current, ...data, tts: { ...previousVoice, ...patchVoice },
      imagenes: { ...asJsonObject(current.imagenes ?? {}), ...asJsonObject(data.imagenes ?? {}) } };
    const saved = await database.studioTariff.upsert({
      where: { studioId }, create: { studioId, data: updated }, update: { data: updated },
    });
    return asJsonObject(saved.data);
  });
}

export async function voiceRate(database: Database, studioId: string): Promise<string | null> {
  const tariff = await getTariff(database, studioId);
  return inputTariffs.parse(tariff).tts?.usd_por_caracter ?? null;
}

export async function imageTariff(database: Database, studioId: string, key: string, defaultRate: string): Promise<string> {
  const tariff = await getTariff(database, studioId);
  return inputTariffs.parse(tariff).imagenes?.[key] ?? defaultRate;
}

function fromStoredDecimal(value: Prisma.Decimal | null): bigint {
  if (!value) return 0n;
  return usdMicros(value.toFixed(8));
}

export async function legacySpending(database: Database, projectId: string): Promise<bigint> {
  const rows = await database.legacyJournal.findMany({
    where: { projectId, kind: "coste" }, select: { data: true },
  });
  return rows.reduce((sum, row) => {
    const parsed = knownUsd.safeParse(row.data);
    if (!parsed.success || !parsed.data.usd) return sum;
    if (asJsonObject(row.data).simulado) return sum;
    return sum + usdMicros(parsed.data.usd);
  }, 0n);
}

export async function availableBudget(database: Database, project: Project, simulated: boolean) {
  if (!project.budgetUsd) return null;
  const totals = await database.costEvent.aggregate({
    where: { projectId: project.id, simulated }, _sum: { amountUsd: true },
  });
  let spent = fromStoredDecimal(totals._sum.amountUsd);
  if (!simulated) spent += await legacySpending(database, project.id);
  return fromStoredDecimal(project.budgetUsd) - spent;
}

export async function checkVoiceBudget(database: Database, project: Project, estimate: string | null, simulated: boolean): Promise<void> {
  const unknown = await database.job.findFirst({
    where: { projectId: project.id, OR: [{ state: "review" }, { operations: { some: { state: "uncertain" } } }] }, select: { id: true },
  });
  if (unknown) throw NEEDS_REVIEW;
  const left = await availableBudget(database, project, simulated);
  if (left != null && (!estimate || left < usdMicros(estimate))) throw BUDGET_EXCEEDED;
}

export async function reserveOperation(claim: JobClaim, key: string, rate: string, characters: number, simulated: boolean, model: string) {
  return reserveCostOperation(claim, key, voiceCost(rate, characters), simulated,
    { provider: "cartesia", model, step: "voz", unit: key, characters });
}

export async function reserveCostOperation(claim: JobClaim, key: string, amount: string, simulated: boolean, metadata: CostOperationMetadata) {
  return withLease(claim, async (database, job) => {
    const existing = await database.jobOperation.findUnique({ where: { jobId_key: { jobId: job.id, key } } });
    if (existing?.state === "completed") {
      if (existing.receipt) return { receipt: asJsonObject(existing.receipt), amount: existing.amountUsd.toFixed(8) };
      throw new StageFailure("PROVIDER_RESULT_UNAVAILABLE", "El proveedor confirmó el consumo, pero no hay un resultado guardado para reutilizar.");
    }
    if (existing?.state === "rejected") {
      await database.jobOperation.update({ where: { jobId_key: { jobId: job.id, key } }, data: {
        state: "inFlight", attempt: job.attempt, amountUsd: amount, provider: metadata.provider, model: metadata.model,
        step: metadata.step, unit: metadata.unit, characters: metadata.characters, simulated, receipt: Prisma.DbNull, resolvedAt: null,
      } });
      return { receipt: null, amount };
    }
    if (existing) throw new StageFailure("PROVIDER_UNCERTAIN", "Hay una síntesis pendiente de revisión.");
    if (!job.projectId) throw new StageFailure("PROJECT_NOT_FOUND", "El consumo necesita un proyecto activo.");
    const project = await database.project.findUniqueOrThrow({ where: { id: job.projectId } });
    const remaining = await availableBudget(database, project, simulated);
    if (remaining != null && usdMicros(amount) > remaining) {
      throw new StageFailure("BUDGET_EXCEEDED", BUDGET_EXCEEDED.message);
    }
    await database.jobOperation.create({
      data: { jobId: job.id, key, state: "inFlight", attempt: job.attempt, amountUsd: amount,
        provider: metadata.provider, model: metadata.model, step: metadata.step, unit: metadata.unit,
        characters: metadata.characters, simulated },
    });
    return { receipt: null, amount };
  });
}

export async function finishOperation(
  claim: JobClaim, key: string, model: string, characters: number, simulated: boolean, receipt: JsonObject,
): Promise<void> {
  return finishCostOperation(claim, key, { model, characters, simulated, receipt, provider: "cartesia", step: "voz", unit: key });
}

export async function recordOperationReceipt(claim: JobClaim, key: string, receipt: JsonObject): Promise<void> {
  await withLease(claim, async (database, job) => {
    const updated = await database.jobOperation.updateMany({
      where: { jobId: job.id, key, attempt: job.attempt, state: "inFlight" }, data: { receipt },
    });
    if (!updated.count) throw new StageFailure("PROVIDER_UNCERTAIN", "No se pudo vincular el resultado a la operación reservada.");
  });
}

export async function finishCostOperation(claim: JobClaim, key: string, output: {
  model: string; characters: number; simulated: boolean; receipt: JsonObject;
  provider: string; step: string; unit?: string; amount?: string;
}) {
  await getPrisma().$transaction(async (database) => {
    const job = await requireLease(database, claim, true);
    const operation = await database.jobOperation.findUniqueOrThrow({ where: { jobId_key: { jobId: job.id, key } } });
    if (operation.state === "completed") return;
    if (operation.state !== "inFlight" || operation.attempt !== job.attempt) {
      throw new StageFailure("PROVIDER_UNCERTAIN", "No se pudo verificar la reserva de la síntesis.");
    }
    await database.jobOperation.update({ where: { jobId_key: { jobId: job.id, key } },
      data: { state: "completed", receipt: output.receipt, resolvedAt: new Date(), amountUsd: output.amount,
        provider: output.provider, model: output.model, step: output.step, unit: output.unit ?? key,
        characters: output.characters, simulated: output.simulated } });
    await database.costEvent.create({ data: {
      studioId: job.studioId, projectId: job.projectId, projectKey: job.projectKey,
      operationKey: `${job.id}:${key}`, characters: output.characters, amountUsd: output.amount ?? operation.amountUsd,
      simulated: output.simulated, provider: output.provider, model: output.model, step: output.step, unit: output.unit ?? key,
    } });
  });
}

export async function completedReceipt(projectId: string, key: string) {
  const previous = await getPrisma().jobOperation.findFirst({ where: { key, state: "completed", job: { projectId } },
    select: { receipt: true }, orderBy: { createdAt: "desc" } });
  if (!previous) return null;
  if (!previous.receipt) throw new StageFailure("PROVIDER_RESULT_UNAVAILABLE", "El proveedor confirmó el consumo, pero no hay un resultado guardado para reutilizar.");
  return previous.receipt;
}

export async function jobReceipt(jobId: string, key: string) {
  const operation = await getPrisma().jobOperation.findUnique({
    where: { jobId_key: { jobId, key } }, select: { state: true, receipt: true },
  });
  if (!operation) return null;
  if (operation.state === "completed") {
    if (operation.receipt) return operation.receipt;
    throw new StageFailure("PROVIDER_RESULT_UNAVAILABLE", "El proveedor confirmó el consumo, pero no hay un resultado guardado para reutilizar.");
  }
  if (operation.state === "uncertain" || operation.state === "inFlight") {
    throw new StageFailure("PROVIDER_UNCERTAIN", "Hay una síntesis pendiente de revisión.");
  }
  return null;
}

export async function rejectOperation(claim: JobClaim, key: string): Promise<void> {
  await getPrisma().$transaction(async (database) => {
    const job = await requireLease(database, claim, true);
    await database.jobOperation.updateMany({
      where: { jobId: job.id, key, attempt: job.attempt, state: "inFlight" },
      data: { state: "rejected", resolvedAt: new Date() },
    });
  });
}

export function readCostEvents(studioId: string, input: { projectId?: string; provider?: string; step?: string; unit?: string; limit: number }) {
  return getPrisma().costEvent.findMany({
    where: { studioId, projectId: input.projectId, provider: input.provider, step: input.step, unit: input.unit },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: input.limit,
  });
}

export function costTotals(studioId: string, projectId?: string) {
  return getPrisma().costEvent.groupBy({
    by: ["provider", "step", "projectKey", "simulated"], where: { studioId, projectId }, _sum: { amountUsd: true }, _count: { _all: true },
  });
}

export function readLegacyEvents(projectId: string, kind: string, limit = 200) {
  return getPrisma().legacyJournal.findMany({
    where: { projectId, kind }, orderBy: { position: "desc" }, take: limit,
  });
}

export function journalJobs(projectId: string, limit: number) {
  return getPrisma().jobEvent.findMany({
    where: { job: { projectId } }, orderBy: [{ createdAt: "desc" }, { sequence: "desc" }], take: limit,
    select: { data: true, event: true, createdAt: true, jobId: true },
  });
}

export function usableBudget(remaining: bigint | null): string | null {
  if (remaining == null) return null;
  return decimalUsd(remaining < 0n ? 0n : remaining);
}

export function performanceSamples(database: Database, studioId: string, step: string) {
  return database.jobObservation.findMany({
    where: { step, job: { studioId } }, orderBy: { createdAt: "desc" }, select: { elapsedMs: true, size: true }, take: 20,
  });
}
