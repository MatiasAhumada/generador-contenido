import { z } from "zod";
import { STEP_KEYS, stepKeySchema } from "@/constants/pipeline.constant";
import { effortSchema, jobPayload, modelSchema } from "@/server/domain/job";
import { slugSchema } from "@/server/domain/project-input";
import { conflict, notFound } from "@/server/http/route";
import { findProject } from "@/server/repository/project.repository";
import { legacyObservations, observations, storeRating } from "@/server/repository/statistics.repository";

export const ratingInput = z.object({ paso: stepKeySchema, proyecto: slugSchema.optional(), trabajo_id: z.uuid().optional(),
  valoracion: z.enum(["bien", "mal"]), nota: z.string().trim().max(400).default(""), modelo: modelSchema.optional(), esfuerzo: effortSchema.optional(),
  _ajuste_cli: z.object({ modelo: modelSchema.optional(), esfuerzo: effortSchema.optional() }).optional() });
export const statisticQuery = z.object({ paso: stepKeySchema.optional(), tamano: z.coerce.number().int().min(0).max(1_000_000).default(0) });

function samples(rows: Awaited<ReturnType<typeof observations>>) {
  return rows.flatMap((row) => {
    const payload = jobPayload.safeParse(row.job.payload);
    if (!payload.success) return [];
    return [{ trabajo_id: row.jobId, paso: row.step, proyecto: row.job.projectKey, fecha: row.createdAt,
      segundos: row.elapsedMs / 1000, tamano: row.size, modelo: payload.data.adjustment.model, esfuerzo: payload.data.adjustment.effort,
      simulado: payload.data.providerMode === "fixture", valoracion: row.rating ? (row.rating.value > 0 ? "bien" : "mal") : null }];
  });
}

function asLegacyObject(value: unknown) {
  return z.record(z.string(), z.unknown()).safeParse(value).data ?? {};
}

function previousSamples(rows: Awaited<ReturnType<typeof legacyObservations>>) {
  return rows.flatMap((row) => {
    const parsed = z.object({ paso: stepKeySchema, registro: z.record(z.string(), z.unknown()) }).safeParse(row.data);
    if (!parsed.success) return [];
    const record = parsed.data.registro;
    const seconds = z.number().finite().positive().safeParse(record.segundos);
    if (!seconds.success) return [];
    const adjustment = asLegacyObject(record.ajuste);
    return [{ trabajo_id: `legado-${row.position}`, paso: parsed.data.paso,
      proyecto: z.string().safeParse(record.proyecto).data ?? "",
      fecha: z.string().safeParse(record.fecha).data ?? "",
      segundos: seconds.data, tamano: z.number().int().nonnegative().safeParse(record.tamano).data ?? 0,
      modelo: z.string().safeParse(adjustment.modelo).data ?? "histórico",
      esfuerzo: z.string().safeParse(adjustment.esfuerzo).data ?? "sin dato", simulado: false, valoracion: null }];
  });
}

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const pivot = Math.floor(sorted.length / 2);
  if (sorted.length % 2) return sorted[pivot];
  return (sorted[pivot - 1] + sorted[pivot]) / 2;
}

export async function statistics(studioId: string, query: z.output<typeof statisticQuery>) {
  const [current, previous] = await Promise.all([observations(studioId, query.paso), legacyObservations(studioId)]);
  const legacy = previousSamples(previous).filter((item) => !query.paso || item.paso === query.paso);
  const history = [...legacy, ...samples(current)];
  if (!query.paso) return { pasos: Object.fromEntries(STEP_KEYS.map((step) => {
    const times = history.filter((item) => item.paso === step).map((item) => item.segundos);
    return [step, { muestras: times.length, segundos: times.length ? median(times) : null }];
  })), total: history.length };

  const groups = new Map<string, typeof history>();
  for (const entry of history) {
    const key = `${entry.modelo}/${entry.esfuerzo}`;
    const group = groups.get(key) ?? [];
    group.push(entry);
    groups.set(key, group);
  }
  const comparativa = [...groups.values()].map((entries) => {
    const real = entries.filter((item) => !item.simulado);
    const counts = real.reduce((total, item) => total + Number(item.valoracion === "bien") - Number(item.valoracion === "mal"), 0);
    const duration = (entry: (typeof entries)[number]) => query.tamano && entry.tamano ? entry.segundos * query.tamano / entry.tamano : entry.segundos;
    return { modelo: entries[0].modelo, esfuerzo: entries[0].esfuerzo, muestras: entries.length, reales: real.length,
      segundos: median((real.length ? real : entries).map(duration)), valoraciones: counts };
  }).sort((a, b) => b.valoraciones - a.valoraciones || a.segundos - b.segundos);
  return { paso: query.paso, comparativa, recomendacion: comparativa.find((entry) => entry.reales > 0) ?? null, historial: history.slice(0, 40).reverse() };
}

export async function rateAdjustment(studioId: string, input: z.output<typeof ratingInput>) {
  if (input.proyecto && !await findProject(studioId, input.proyecto)) notFound();
  const model = input._ajuste_cli?.modelo ?? input.modelo;
  const effort = input._ajuste_cli?.esfuerzo ?? input.esfuerzo;
  const match = samples(await observations(studioId, input.paso, input.proyecto)).find((entry) =>
    (!input.trabajo_id || input.trabajo_id === entry.trabajo_id) && (!model || model === entry.modelo) && (!effort || effort === entry.esfuerzo));
  if (!match) conflict("No hay una ejecución de ese ajuste para valorar.");
  const saved = await storeRating(studioId, match.trabajo_id, input.paso, input.valoracion === "bien" ? 1 : -1, input.nota);
  if (!saved) conflict("La ejecución ya no está disponible.");
  const stats = await statistics(studioId, { paso: input.paso, tamano: 0 });
  return { anotada: { ...match, nota: input.nota, valoracion: input.valoracion }, recomendacion: stats.recomendacion ?? null };
}
