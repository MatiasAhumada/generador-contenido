import { frameSpending, projectBudgetView } from "@/server/repository/project-budget";
import { providerMode } from "@/server/config/worker";
import { z } from "zod";
import { getPrisma } from "@/lib/prisma";
import { asJsonObject, type JsonObject } from "@/server/domain/json";
import { decimalUsd, usdInput, usdMicros } from "@/server/domain/money";
import { publicProjectJson } from "@/server/domain/project-view";
import { notFound } from "@/server/http/route";
import { costTotals, getTariff, journalJobs, legacySpending, readCostEvents, readLegacyEvents, setTariff } from "@/server/repository/accounting.repository";
import { findProject } from "@/server/repository/project.repository";
import { updateBudget } from "@/server/repository/generation.repository";

export const accountingLimit = z.coerce.number().int().min(0).max(1000).default(200);
const sealedText = z.string().trim().min(1).max(128);
const secretField = /^(?:token|api[_-]?key|auth(?:orization)?|password|secret|clave|traza|traceback)$/i;
export const costFilter = z.object({ proveedor: sealedText.optional(), paso: sealedText.optional(), unidad: sealedText.optional(), limite: accountingLimit });

async function scopedProject(studioId: string, pid: string) {
  const project = await findProject(studioId, pid);
  if (!project) notFound();
  return project;
}

export async function tariffs(studioId: string) {
  return { tarifas: await getTariff(getPrisma(), studioId) };
}

export async function editTariffs(studioId: string, input: JsonObject) {
  return { tarifas: await setTariff(studioId, input.tarifas ?? input) };
}

export async function assignBudget(studioId: string, pid: string, input: JsonObject) {
  let amount: string | null;
  if (Object.hasOwn(input, "presupuesto_usd")) amount = usdInput.nullable().parse(input.presupuesto_usd);
  else amount = usdInput.nullable().parse(input.usd);
  const row = await updateBudget(studioId, pid, amount);
  if (!row) notFound();
  return row;
}

export async function projectCosts(studioId: string, pid: string) {
  const project = await scopedProject(studioId, pid);
  const budget = await getPrisma().$transaction(db => projectBudgetView(db, project.id, providerMode() === "fixture"));
  const group = await costTotals(studioId, project.id);
  const legacy = await legacySpending(getPrisma(), project.id);
  const editorial = frameSpending(project.config, false);
  let actual = legacy + editorial;
  let simulated = frameSpending(project.config, true);
  const providers = new Map<string, bigint>();
  const steps = new Map<string, bigint>();
  if (editorial) {
    providers.set("openrouter", editorial);
    steps.set("assets", editorial);
  }
  for (const row of group) {
    const amount = usdMicros(row._sum.amountUsd?.toFixed(8) ?? "0");
    if (row.simulated) { simulated += amount; continue; }
    actual += amount;
    providers.set(row.provider, (providers.get(row.provider) ?? 0n) + amount);
    steps.set(row.step, (steps.get(row.step) ?? 0n) + amount);
  }
  const format = (entries: Map<string, bigint>) => Object.fromEntries(Array.from(entries).map(([key, amount]) => [key, Number(decimalUsd(amount))]));
  return { proyecto: pid, usd: Number(decimalUsd(actual)), total_usd: Number(decimalUsd(actual)),
    total_simulado_usd: Number(decimalUsd(simulated)), total_legacy_usd: Number(decimalUsd(legacy)),
    por_proveedor: format(providers), por_paso: format(steps), presupuesto_usd: budget.limit, disponible_usd: budget.available, presupuesto: budget, aproximado: true };
}

export async function globalCosts(studioId: string, limit: number, batch: string[] = []) {
  const rows = await costTotals(studioId);
  const selection = new Set(batch);
  const videos = await getPrisma().project.findMany({
    where: { studioId, ...(batch.length && { publicId: { in: batch } }) },
    select: { publicId: true, config: true },
  });
  let billed = 0n, simulated = 0n;
  const byProject = new Map<string, { usd: bigint; simulado_usd: bigint }>();
  for (const video of videos) {
    const usd = frameSpending(video.config, false);
    const simulatedFrames = frameSpending(video.config, true);
    if (usd || simulatedFrames) byProject.set(video.publicId, { usd, simulado_usd: simulatedFrames });
    billed += usd;
    simulated += simulatedFrames;
  }
  for (const row of rows) {
    if (selection.size && !selection.has(row.projectKey)) continue;
    const micros = usdMicros(row._sum.amountUsd?.toFixed(8) ?? "0");
    if (row.simulated) simulated += micros;
    else billed += micros;
    const total = byProject.get(row.projectKey) ?? { usd: 0n, simulado_usd: 0n };
    if (row.simulated) total.simulado_usd += micros;
    else total.usd += micros;
    byProject.set(row.projectKey, total);
  }
  let projects = [...byProject].map(([proyecto, values]) => ({ proyecto, usd: Number(decimalUsd(values.usd)), simulado_usd: Number(decimalUsd(values.simulado_usd)) }));
  projects.sort((left, right) => right.usd - left.usd || left.proyecto.localeCompare(right.proyecto));
  if (limit) projects = projects.slice(0, limit);
  return { proyectos: projects, usd: Number(decimalUsd(billed)), simulado_usd: Number(decimalUsd(simulated)) };
}

function auditFields(row: JsonObject): JsonObject {
  return Object.fromEntries(Object.entries(row).filter(([key]) => !secretField.test(key)));
}

export async function projectCostEvents(studioId: string, pid: string, query: z.output<typeof costFilter>) {
  const project = await scopedProject(studioId, pid);
  const limit = query.limite || 1000;
  const current = await readCostEvents(studioId, {
    projectId: project.id, provider: query.proveedor, step: query.paso, unit: query.unidad, limit,
  });
  const previous = await readLegacyEvents(project.id, "coste", limit);
  const files = new Set(project.files.map((file) => file.path));
  const historical = previous.map((row) => auditFields(asJsonObject(publicProjectJson(row.data, pid, files))))
    .filter((data) => (!query.proveedor || data.proveedor === query.proveedor) &&
      (!query.paso || data.paso === query.paso) && (!query.unidad || data.unidad === query.unidad));
  const events = [...current.map((row) => ({
    id: row.id, fecha: row.createdAt, proveedor: row.provider, paso: row.step, unidad: row.unit,
    modelo: row.model, caracteres: row.characters, usd: Number(row.amountUsd.toString()), simulado: row.simulated,
  })), ...historical].slice(0, limit);
  return { proyecto: pid, eventos: events, total: events.length };
}

export async function projectJournal(studioId: string, pid: string, query: { paso?: string; unidad?: string; limite: number }) {
  const project = await scopedProject(studioId, pid);
  const limit = query.limite || 1000;
  const current = await journalJobs(project.id, limit);
  const previous = await readLegacyEvents(project.id, "bitacora", limit);
  const files = new Set(project.files.map((file) => file.path));
  const events = [
    ...current.map((row) => {
      const snapshot = asJsonObject(row.data);
      return asJsonObject({
        fecha: row.createdAt.toISOString(), evento: snapshot.evento ?? row.event, trabajo_id: row.jobId,
        paso: snapshot.paso ?? null, estado: snapshot.estado ?? null, mensaje: snapshot.mensaje ?? "",
      });
    }),
    ...previous.map((row) => auditFields(asJsonObject(publicProjectJson(row.data, pid, files)))),
  ].filter((row) => (!query.paso || row.paso === query.paso) && (!query.unidad || row.unidad === query.unidad)).slice(0, limit);
  return { proyecto: pid, eventos: events, bitacora: events, total: events.length };
}
