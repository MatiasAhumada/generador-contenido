import { spendingMode, spendingSignature } from "@/server/domain/production-spending";
import { DEFAULT_SHORT_BUDGET_USD, projectBudgetPolicy } from "@/server/config/project-budget-grants";
import type { Prisma } from "@/generated/prisma/client";
import { decimalUsd, usdInput, usdMicros } from "@/server/domain/money";
import { localOperatingEstimate, spendingPolicy, withFee } from "@/server/domain/spending";
import { asJsonObject } from "@/server/domain/json";
import { StageFailure } from "@/server/errors/job-errors";

type Database = Prisma.TransactionClient;
export const SHORT_CAP_USD = DEFAULT_SHORT_BUDGET_USD;

export function assertAccumulatedBudget(committed: bigint, amount: string, limit = SHORT_CAP_USD) {
  if (committed + usdMicros(amount) > usdMicros(limit))
    throw new StageFailure("SHORT_BUDGET_EXCEEDED", `El consumo acumulado y reservado superaría el límite de USD ${limit}.`);
}

export async function lockSpending(db: Database, studioId: string) {
  await db.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${"spending:" + studioId}, 0))`;
}

function frames(rawConfig: Prisma.JsonValue, simulated: boolean) {
  const config = asJsonObject(rawConfig);
  const candidates = [...Object.values(asJsonObject(config.editorial_scene_frames ?? {})),
    config.fotograma_editorial, config.fotograma_editorial_anterior,
    ...(Array.isArray(config.editorial_historial) ? config.editorial_historial : [])];
  const seen = new Set<string>();
  return candidates.flatMap(raw => {
    const frame = asJsonObject(raw ?? {});
    if (typeof frame.id !== "string" || seen.has(frame.id) || Boolean(frame.simulado) !== simulated || frame.estado === "fallido") return [];
    seen.add(frame.id);
    const pending = frame.estado === "enviando" || frame.estado === "incierto";
    const fee = typeof frame.feeBps === "number" ? frame.feeBps : 0;
    const estimate = usdMicros(withFee(usdInput.parse(frame.estimado), fee));
    const actual = frame.real == null ? null : usdMicros(withFee(usdInput.parse(frame.real), fee));
    return [{ pending, estimate, actual, fee, amount: actual ?? estimate, start: Number(frame.inicio ?? 0) }];
  });
}

export function frameSpending(config: Prisma.JsonValue, simulated: boolean) {
  return frames(config, simulated).reduce((sum, frame) => frame.pending ? sum : sum + frame.amount, 0n);
}

async function dailyBalance(db: Database, studioId: string, simulated: boolean) {
  const day = new Date();
  day.setUTCHours(0, 0, 0, 0);
  const events = await db.costEvent.aggregate({ where: { studioId, simulated, createdAt: { gte: day } }, _sum: { amountUsd: true } });
  const pending = await db.jobOperation.aggregate({ where: { job: { studioId }, simulated, state: { in: ["inFlight", "uncertain"] } }, _sum: { amountUsd: true } });
  const projects = await db.project.findMany({ where: { studioId }, select: { config: true } });
  let total = usdMicros(events._sum.amountUsd?.toFixed(8) ?? "0") + usdMicros(pending._sum.amountUsd?.toFixed(8) ?? "0");
  for (const project of projects) for (const frame of frames(project.config, simulated)) {
    if (frame.pending || frame.start >= day.getTime()) total += frame.amount;
  }
  return total;
}

function remaining(limit: string, used: bigint) {
  const balance = usdMicros(limit) - used;
  return decimalUsd(balance > 0n ? balance : 0n);
}

export async function projectBudgetView(db: Database, projectId: string, simulated: boolean) {
  const { studioId } = await db.project.findUniqueOrThrow({ where: { id: projectId }, select: { studioId: true } });
  await lockSpending(db, studioId);
  const project = await db.project.findUniqueOrThrow({ where: { id: projectId }, select: { id: true, studioId: true, publicId: true, config: true, budgetUsd: true,
    steps: { where: { key: "voz" }, select: { key: true, params: true } } } });
  const policy = projectBudgetPolicy(project);
  const custom = project.budgetUsd?.toFixed(8);
  const limit = custom && usdMicros(custom) > 0n && usdMicros(custom) < usdMicros(policy.limit) ? custom : policy.limit;
  const operations = await db.jobOperation.findMany({ where: { job: { projectId }, simulated, state: { not: "rejected" } },
    select: { jobId: true, key: true, state: true, amountUsd: true, estimatedUsd: true, actualUsd: true, feeBps: true, step: true, provider: true } });
  const keys = new Set<string>();
  let committed = 0n, reserved = 0n, estimated = 0n, actual = 0n, voice = 0n, retries = 0n, fees = 0n;
  let premiumVisual = 0n;
  let openRouterVoice = 0n;
  let pending = false;
  for (const op of operations) {
    keys.add(`${op.jobId}:${op.key}`);
    const amount = usdMicros(op.amountUsd.toFixed(8));
    committed += amount;
    estimated += usdMicros((op.estimatedUsd ?? op.amountUsd).toFixed(8));
    if (op.state !== "completed") { pending = true; reserved += amount; }
    else if (op.provider === "openrouter") actual += usdMicros(op.actualUsd?.toFixed(8) ?? "0");
    if (op.step === "voz") voice += amount;
    if (op.provider === "openrouter" && op.step === "voz") openRouterVoice += amount;
    if (op.provider === "openrouter" && op.step === "assets") premiumVisual += amount;
    if (op.key.endsWith(":retry")) retries += amount;
    if (op.feeBps) fees += amount - amount * 10000n / BigInt(10000 + op.feeBps);
  }
  const events = await db.costEvent.findMany({ where: { projectId, simulated }, select: { operationKey: true, amountUsd: true } });
  for (const event of events) if (!keys.has(event.operationKey)) committed += usdMicros(event.amountUsd.toFixed(8));
  if (!simulated) {
    const legacy = await db.legacyJournal.findMany({ where: { projectId, kind: "coste" }, select: { data: true } });
    for (const row of legacy) {
      const data = asJsonObject(row.data);
      const cost = usdInput.safeParse(data.usd);
      if (!data.simulado && cost.success) committed += usdMicros(cost.data);
    }
  }
  for (const frame of frames(project.config, simulated)) {
    committed += frame.amount;
    premiumVisual += frame.amount;
    fees += frame.amount - frame.amount * 10000n / BigInt(10000 + frame.fee);
    estimated += frame.estimate;
    if (frame.pending) { pending = true; reserved += frame.amount; }
    else actual += frame.actual ?? 0n;
  }
  const dailyLimit = spendingPolicy().daily;
  const daily = await dailyBalance(db, studioId, simulated);
  const mode = spendingMode(project.config);
  return { mode, revision: spendingSignature(project), openRouterVoice: decimalUsd(openRouterVoice),
    premiumVisual: decimalUsd(premiumVisual), codex: "quota", localOperatingUsd: localOperatingEstimate(mode),
    limit, committed: decimalUsd(committed), available: remaining(limit, committed),
    dailyLimit, dailyAvailable: remaining(dailyLimit, daily), dailyCommitted: decimalUsd(daily),
    pending, reserved: decimalUsd(reserved), estimated: decimalUsd(estimated), actual: decimalUsd(actual),
    voice: decimalUsd(voice), retries: decimalUsd(retries), fees: decimalUsd(fees),
    rehearsal: Boolean(asJsonObject(project.config).short_rehearsal),
    baseline: policy.grant?.baseline ?? null, additional: policy.grant?.additional ?? null };
}

export async function projectCommitted(db: Database, projectId: string, simulated: boolean) {
  return usdMicros((await projectBudgetView(db, projectId, simulated)).committed);
}

export async function assertProjectBudget(db: Database, projectId: string, amount: string, simulated: boolean, feeBps = spendingPolicy().feeBps) {
  const budget = await projectBudgetView(db, projectId, simulated);
  if (budget.rehearsal) throw new StageFailure("REHEARSAL_READ_ONLY", "El ensayo no admite generación paga.");
  if (budget.pending) throw new StageFailure("PROVIDER_UNCERTAIN", "Conciliá la compra pendiente antes de iniciar otra.");
  const gross = withFee(amount, feeBps);
  assertAccumulatedBudget(usdMicros(budget.committed), gross, budget.limit);
  if (usdMicros(gross) > usdMicros(budget.dailyAvailable)) throw new StageFailure("DAILY_BUDGET_EXCEEDED", "La compra supera el saldo diario del estudio (UTC).");
  return gross;
}
