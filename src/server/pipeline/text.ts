import { defaultVoice, speechModel } from "@/schemas/speech.schema";
import { z } from "zod";
import { asJsonObject, type JsonObject } from "@/server/domain/json";
import { effortSchema, languageCode, modelSchema, voiceId } from "@/server/domain/job";

const ALIASES = { haiku: "gpt-6-luna", sonnet: "gpt-6.1-sol", opus: "gpt-6-astra" };
const CADENCE: Record<string, number> = { es: 2.3, en: 2.553 };
const SPEEDS = { slowest: 0.7, slow: 0.85, normal: 1, fast: 1.15, fastest: 1.3 };
const NATURAL_GAP_SECONDS = 0.54;
export const speeds = z.enum(["slowest", "slow", "normal", "fast", "fastest"]);
export const MAX_TEXT = 400_000;
const MIN_DURATION = 10;
const MAX_DURATION = 7200;
const WORDS_PER_BLOCK = 70;
const DEFAULT_TOLERANCE = 0.15;

const sourceSchema = z.object({
  texto: z.string().trim().min(1).max(MAX_TEXT),
  titulo: z.string().max(1000).optional().default(""),
  idioma: z.union([languageCode, z.literal("")]).optional().default(""),
});
export const briefOptions = z.object({
  duracion_objetivo_s: z.number().min(1).max(MAX_DURATION).optional().default(30),
  tolerancia: z.number().min(0).max(0.3).optional().default(DEFAULT_TOLERANCE),
  idioma_salida: languageCode.optional().default("es"),
  instrucciones: z.string().max(50_000).optional().default(""),
  formato: z.enum(["horizontal", "vertical"]).optional().default("vertical"),
  velocidad: speeds.optional().default("normal"),
  palabras_por_bloque: z.number().int().min(10).max(600).optional().default(WORDS_PER_BLOCK),
  hueco_minimo: z.number().min(0).max(10).optional().default(0),
  voz_id: voiceId.optional(),
});
export const voiceOptions = z.preprocess((raw) => {
  const input = z.record(z.string(), z.unknown()).safeParse(raw);
  if (!input.success) return raw;
  const voice = input.data;
  if (voice.proveedor) return voice;
  if (voice.voz_id || voice.modelo) return { ...voice, proveedor: "cartesia" };
  return { ...defaultVoice, ...voice };
}, z.object({
  proveedor: z.enum(["cartesia", "openrouter"]),
  modelo_openrouter: speechModel.optional(),
  voz_openrouter: z.string().min(1).max(128).optional(),
  modelo: z.string().regex(/^sonic(?:[-.][a-z0-9]+)*$/).max(64).optional().default("sonic-3.5"),
  voz_id: voiceId.optional(), idioma: languageCode.optional().default("es"), velocidad: speeds.optional().default("normal"),
  hueco_minimo: z.number().min(0).max(10).optional().default(1),
  emociones: z.array(z.string().regex(/^[a-z]+(?::[a-z]+)?$/)).max(10).optional().default([]),
}));
export type VoiceOptions = z.output<typeof voiceOptions>;
const blockId = z.string().regex(/^[A-Za-z0-9_-]{1,40}$/);
export const blockSchema = z.object({
  id: blockId, texto: z.string().trim().min(1).max(80_000),
}).loose();
export const scriptSchema = z.object({ bloques: z.array(blockSchema).min(1).max(1200) });
export type ScriptBlock = { id: string; texto: string; [key: string]: unknown };

export function selectModel(raw: unknown, top?: { modelo?: string; esfuerzo?: string }) {
  const params = z.object({ modelo: modelSchema.optional(), esfuerzo: effortSchema.optional() }).parse(raw);
  const alias = top?.modelo ?? params.modelo ?? "gpt-6-luna";
  const aliases = new Map(Object.entries(ALIASES));
  return { model: aliases.get(alias) ?? alias, effort: effortSchema.parse(top?.esfuerzo ?? params.esfuerzo ?? "high") };
}

export function words(text: string): string[] {
  const cleaned = text.replace(/<[^<>]*>/g, "").trim();
  if (!cleaned) return [];
  return cleaned.split(/\s+/u);
}

export function speedFactor(speed: VoiceOptions["velocidad"]): number {
  return SPEEDS[speed];
}

export function ingest(params: JsonObject, title: string) {
  const source = sourceSchema.parse({ titulo: title, ...params });
  const paragraphs = source.texto.split(/\r?\n\s*\r?\n/u).map((paragraph) => paragraph.trim().replace(/\s+/gu, " ")).filter(Boolean);
  const transcript = paragraphs.map((paragraph) => ({ texto: paragraph, t_in: 0, t_out: 0 }));
  const count = source.texto.split(/\s+/u).length;
  const metadata = { titulo: source.titulo, origen: "escrito", palabras_transcript: count,
    duracion_s: 0, idioma_transcript: source.idioma, sin_tiempos: true };
  const outputs = { palabras: count, parrafos: paragraphs.length, caracteres: Array.from(source.texto).length,
    sin_tiempos: true, metadatos: metadata, avisos: [], resumen: `${count} palabras de material escrito`,
    ingesta_fichero: "ingesta.json", transcript_fichero: "transcript.json", material: "material.txt" };
  return { source, transcript, outputs };
}

export function calculateBrief(input: unknown, reference: JsonObject = {}) {
  const options = briefOptions.parse(input);
  const duration = Math.max(options.duracion_objetivo_s, MIN_DURATION);
  const cadence = (CADENCE[options.idioma_salida.split("-")[0]] ?? 2.45) * speedFactor(options.velocidad);
  const gap = Math.max(0, options.hueco_minimo - NATURAL_GAP_SECONDS);
  const blockCount = (count: number) => Math.max(1, Math.round(count / options.palabras_por_bloque));
  const breakDuration = (count: number) => (blockCount(count) - 1) * gap;
  let budget = Math.round(duration * cadence);
  for (let pass = 0; pass < 2; pass++) budget = Math.max(1, Math.round((duration - breakDuration(budget)) * cadence));
  const minimum = Math.max(1, Math.round(budget * (1 - options.tolerancia)));
  const maximum = Math.max(minimum, Math.round(budget * (1 + options.tolerancia)));
  const notices: string[] = [];
  if (duration > options.duracion_objetivo_s) notices.push(`La duración mínima es ${MIN_DURATION} segundos.`);
  const available = z.number().safeParse(reference.palabras_transcript).data ?? 0;
  if (available && available < minimum) notices.push("El material de referencia es más corto que el guion previsto.");
  return {
    instrucciones: options.instrucciones, idioma_salida: options.idioma_salida, formato: options.formato,
    duracion_objetivo_s: duration, duracion_pedida_s: options.duracion_objetivo_s, duracion_minima_s: MIN_DURATION,
    palabras_por_segundo: Number(cadence.toFixed(3)), cadencia_origen: "idioma", velocidad: options.velocidad,
    hueco_minimo: options.hueco_minimo, voz_id: options.voz_id ?? null, aire_s: Number(breakDuration(budget).toFixed(2)),
    segundos_minimo: Number((minimum / cadence + breakDuration(minimum)).toFixed(2)),
    segundos_maximo: Number((maximum / cadence + breakDuration(maximum)).toFixed(2)),
    presupuesto_palabras: budget, palabras_minimo: minimum, palabras_maximo: maximum,
    margen: { minimo: minimum, maximo: maximum, tolerancia: options.tolerancia }, tomas_de_la_voz: 0,
    bloques_estimados: blockCount(budget),
    palabras_por_bloque: options.palabras_por_bloque, referencia: reference, avisos: notices,
  };
}

export function normalizeBlocks(result: unknown): ScriptBlock[] {
  const parsed = z.union([
    scriptSchema, z.object({ guion: z.array(blockSchema).min(1).max(1200) }), z.array(blockSchema).min(1).max(1200),
  ]).parse(result);
  let blocks: ScriptBlock[];
  if (Array.isArray(parsed)) blocks = parsed;
  else if ("bloques" in parsed) blocks = parsed.bloques;
  else blocks = parsed.guion;
  if (new Set(blocks.map((block) => block.id)).size !== blocks.length) throw new Error("El guion repite identificadores de bloque.");
  return blocks;
}

export function scriptOutput(blocks: ScriptBlock[], options: JsonObject) {
  const size = blocks.reduce((total, block) => total + words(block.texto).length, 0);
  return { outputs: asJsonObject({ bloques: blocks, guion_fichero: "guion.json", palabras: size,
    idioma: options.idioma_salida ?? "es", resumen: `${blocks.length} bloques · ${size} palabras` }), size };
}

export function sourceBlocks(text: string): ScriptBlock[] {
  const paragraphs = text.split(/\r?\n\s*\r?\n/u).map((p) => p.trim()).filter(Boolean);
  return paragraphs.map((text, index) => ({ id: `B${String(index + 1).padStart(3, "0")}`, texto: text }));
}
