import { assertPurchase } from "@/server/domain/production-spending";
import { spendingPolicy, withFee, requirePrice } from "@/server/domain/spending";
import { assertProjectBudget, lockSpending } from "./project-budget";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { CARTESIA_REFERENCE_USD_PER_CHARACTER } from "@/constants/production-cost.constant";
import { getPrisma } from "@/lib/prisma";
import { asJsonObject, type JsonObject } from "@/server/domain/json";
import { usdInput, usdMicros, voiceCost } from "@/server/domain/money";
import { type JobClaim } from "@/server/domain/job";
import { ApiError } from "@/server/errors/api-error";
import { StageFailure } from "@/server/errors/job-errors";
import { requireLease, withLease } from "./job.repository";
import { writeStudio } from "./studio.repository";
import { assertHybridBudget } from "./hybrid.repository";

type Database = Prisma.TransactionClient;
type CostOperationMetadata = { provider: string; model: string; step: string; unit: string; characters: number };
export const NEEDS_REVIEW = new ApiError(409, "PROVIDER_UNCERTAIN", "Hay un consumo pendiente de revisión en el proyecto.");

const inputTariffs = z.object({
  tts: z.object({ usd_por_caracter: usdInput.refine((value) => Number(value) <= 1).nullable() }).loose().optional(),
  moneda: z.literal("USD").optional(),
  imagenes: z.record(z.string(), usdInput.refine((value) => Number(value) <= 10)).optional(),
}).loose();
const knownUsd = z.object({ usd: usdInput.nullish() }).loose();

export async function getTariff(database: Database, studioId: string): Promise<JsonObject> {
  const record = await database.studioTariff.findUnique({ where: { studioId } });
  return asJsonObject(record?.data ?? { moneda: "USD", tts: { proveedor: "openrouter", usd_por_caracter: null } });
}

export async function setTariff(studioId: string, input: unknown) {
  const data = asJsonObject(inputTariffs.parse(input));
  return writeStudio(studioId, async (database) => {
    await lockSpending(database, studioId);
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

export async function speechRate(database: Database, studioId: string, model: string) {
  const tts = asJsonObject((await getTariff(database, studioId)).tts ?? {});
  return tts.proveedor === "openrouter" && tts.modelo === model ? usdInput.safeParse(tts.usd_por_caracter).data ?? null : null;
}

export function voiceRate(): string {
  return CARTESIA_REFERENCE_USD_PER_CHARACTER;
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

export async function assertReviewedOperations(database: Database, projectId: string): Promise<void> {
  const unknown = await database.job.findFirst({
    where: { projectId, OR: [{ state: "review" }, { operations: { some: { state: "uncertain", OR: [{ provider: null }, { provider: { not: "openrouter" } }, { AND: [{ key: { not: { startsWith: "hybrid:" } } }, { key: { not: { startsWith: "editorial:" } } }] }] } } }] }, select: { id: true },
  });
  if (unknown) throw NEEDS_REVIEW;
}

export async function reserveOperation(claim: JobClaim, key: string, rate: string, characters: number, simulated: boolean, model: string, provider: "openrouter" | "cartesia" = "cartesia") {
  return reserveCostOperation(claim, key, voiceCost(rate, characters), simulated,
    { provider, model, step: "voz", unit: key, characters });
}

export async function reserveCostOperation(claim: JobClaim, key: string, price: string | null, simulated: boolean, metadata: CostOperationMetadata) {
  return withLease(claim, async (database, job) => {
    const existing = await database.jobOperation.findUnique({ where: { jobId_key: { jobId: job.id, key } } });
    if (existing?.state === "completed") {
      if (existing.receipt) return { receipt: asJsonObject(existing.receipt), amount: existing.amountUsd.toFixed(8) };
      throw new StageFailure("PROVIDER_RESULT_UNAVAILABLE", "El proveedor confirmó el consumo, pero no hay un resultado guardado para reutilizar.");
    }
    if (!job.projectId) throw new StageFailure("PROJECT_NOT_FOUND", "El consumo necesita un proyecto activo.");
    if (existing && existing.state !== "rejected") throw new StageFailure("PROVIDER_UNCERTAIN", "Hay una compra pendiente de revisión.");
    const feeBps = metadata.provider === "openrouter" ? spendingPolicy().feeBps : 0;
    const amount = await assertProjectBudget(database, job.projectId, requirePrice(price), simulated, feeBps);
    const project = await database.project.findUniqueOrThrow({
      where: { id: job.projectId },
      select: { config: true, steps: { where: { key: "voz" }, select: { key: true, params: true } } },
    });
    assertPurchase(project, asJsonObject(job.payload).spendingSignature, metadata.step);
    if (!simulated && metadata.provider === "openrouter" && metadata.step === "voz") {
      const current = requirePrice(await speechRate(database, job.studioId, metadata.model));
      if (voiceCost(current, metadata.characters) !== withFee(requirePrice(price), 0))
        throw new StageFailure("QUOTE_CHANGED", "Cambió la tarifa de voz. Volvé a cotizar.");
    }
    if (metadata.provider === "openrouter") {
      if (key.startsWith("hybrid:") || asJsonObject(project.config).modo_visual === "hibrido" || asJsonObject(project.config).hibrido_iniciado) await assertHybridBudget(database, job.projectId, amount, key.endsWith(":retry"), key.startsWith("hybrid:"), simulated);
    }
    if (existing?.state === "rejected") {
      await database.jobOperation.update({ where: { jobId_key: { jobId: job.id, key } }, data: {
        state: "inFlight", attempt: job.attempt, amountUsd: amount, estimatedUsd: amount, feeBps, provider: metadata.provider, model: metadata.model,
        step: metadata.step, unit: metadata.unit, characters: metadata.characters, simulated, receipt: Prisma.DbNull, resolvedAt: null,
      } });
      return { receipt: null, amount };
    }
    await database.jobOperation.create({
      data: { jobId: job.id, key, state: "inFlight", attempt: job.attempt, amountUsd: amount, estimatedUsd: amount, feeBps,
        provider: metadata.provider, model: metadata.model, step: metadata.step, unit: metadata.unit,
        characters: metadata.characters, simulated },
    });
    return { receipt: null, amount };
  });
}

export async function finishOperation(
  claim: JobClaim, key: string, model: string, characters: number, simulated: boolean, receipt: JsonObject, provider: "openrouter" | "cartesia" = "cartesia", amount?: string,
): Promise<void> {
  return finishCostOperation(claim, key, { model, characters, simulated, receipt, provider, amount, step: "voz", unit: key });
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
    await lockSpending(database, job.studioId);
    const actual = output.amount == null ? undefined : withFee(output.amount, operation.feeBps);
    await database.jobOperation.update({ where: { jobId_key: { jobId: job.id, key } },
      data: { state: "completed", receipt: output.receipt, resolvedAt: new Date(), amountUsd: actual, actualUsd: actual,
        provider: output.provider, model: output.model, step: output.step, unit: output.unit ?? key,
        characters: output.characters, simulated: output.simulated } });
    await database.costEvent.create({ data: {
      studioId: job.studioId, projectId: job.projectId, projectKey: job.projectKey,
      operationKey: `${job.id}:${key}`, characters: output.characters, amountUsd: actual ?? operation.amountUsd,
      simulated: output.simulated, provider: output.provider, model: output.model, step: output.step, unit: output.unit ?? key,
    } });
  });
}

export async function completedReceipt(studioId: string, projectId: string, key: string, simulated: boolean) {
  const previous = await getPrisma().jobOperation.findFirst({ where: { key, simulated, state: "completed", job: { studioId, projectId } },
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
    await lockSpending(database, job.studioId);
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

export function performanceSamples(database: Database, studioId: string, step: string) {
  return database.jobObservation.findMany({
    where: { step, job: { studioId } }, orderBy: { createdAt: "desc" }, select: { elapsedMs: true, size: true }, take: 20,
  });
}
