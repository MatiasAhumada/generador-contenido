import { z } from "zod";
import type { StepKey } from "@/constants/pipeline.constant";
import { jsonObjectSchema, type JsonObject } from "./json";
import { presetIdSchema, projectNameSchema } from "./project-input";

export const presetTypeSchema = z.enum(["guion", "estilo", "rotulos", "voz", "canal"]);
export const presetInputSchema = z.object({
  id: presetIdSchema.optional(),
  tipo: presetTypeSchema,
  nombre: projectNameSchema,
  nota: z.string().max(2000).optional(),
  datos: jsonObjectSchema,
  miniatura: z.string().max(1024).optional(),
});

const catalog = {
  guion: { nombre: "Guion", claves: ["instrucciones", "idioma_salida", "idiomas_salida", "duracion_objetivo_s", "palabras_por_bloque", "anotaciones_voz", "emocion_en_voz", "modelo", "esfuerzo"], pasos: ["brief", "guion"] },
  estilo: { nombre: "Estilo gráfico", claves: ["referencias", "guia", "url", "moodboard", "calidad", "min_s", "max_s", "min_s_rotulos"], pasos: ["assets"] },
  rotulos: { nombre: "Grafismo", claves: ["diseno", "paleta", "subtitulo_tam"], pasos: ["callouts"] },
  voz: { nombre: "Voz", claves: ["modelo", "voz_id", "voz_nombre", "idioma", "velocidad", "emociones", "hueco_minimo"], pasos: ["voz"] },
  canal: { nombre: "Canal", claves: ["guion", "estilo", "voz", "rotulos", "origen"], pasos: ["brief", "guion", "assets", "voz", "callouts"] },
} as const;

export const PRESET_CATALOG = Object.entries(catalog).map(([id, definition]) => ({ id, ...definition }));
export type PresetType = keyof typeof catalog;

export function presetBlock(value: unknown): JsonObject {
  const parsed = jsonObjectSchema.safeParse(value);
  return parsed.success ? parsed.data : {};
}

function pick(data: JsonObject, keys: readonly string[]): JsonObject {
  return Object.fromEntries(Object.entries(data).filter(([key]) => keys.includes(key)));
}

export function validatePresetData(type: PresetType, data: JsonObject): JsonObject {
  const keys = new Set<string>(catalog[type].claves);
  z.array(z.string().refine((key) => keys.has(key))).parse(Object.keys(data));
  if (type !== "canal") return data;
  const cleaned: JsonObject = {};
  for (const key of ["guion", "estilo", "voz", "rotulos"] as const) {
    if (Object.hasOwn(data, key)) cleaned[key] = validatePresetData(key, jsonObjectSchema.parse(data[key]));
  }
  if (Object.hasOwn(data, "origen")) cleaned.origen = jsonObjectSchema.parse(data.origen);
  return cleaned;
}

export function presetParams(type: PresetType, data: JsonObject, current: Partial<Record<StepKey, JsonObject>> = {}): Partial<Record<StepKey, JsonObject>> {
  if (type === "canal") {
    const changes: Partial<Record<StepKey, JsonObject>> = {};
    for (const key of ["guion", "estilo", "voz", "rotulos"] as const) {
      const block = presetBlock(data[key]);
      if (Object.keys(block).length) Object.assign(changes, presetParams(key, block, current));
    }
    const narration = pick(presetBlock(data.voz), ["velocidad", "hueco_minimo", "voz_id"]);
    if (Object.keys(narration).length) changes.brief = { ...changes.brief, ...narration };
    return changes;
  }
  if (type === "guion") {
    const brief = pick(data, ["instrucciones", "idioma_salida", "duracion_objetivo_s", "palabras_por_bloque"]);
    if (!brief.idioma_salida && Array.isArray(data.idiomas_salida) && data.idiomas_salida.length) {
      brief.idioma_salida = data.idiomas_salida[0];
    }
    return { brief, guion: pick(data, ["anotaciones_voz", "emocion_en_voz", "modelo", "esfuerzo"]) };
  }
  if (type === "estilo") {
    const previous = presetBlock(current.assets?.estilo);
    return {
      assets: {
        ...pick(data, ["calidad", "min_s", "max_s", "min_s_rotulos"]),
        estilo: { ...previous, ...pick(data, ["referencias", "guia"]) },
      },
    };
  }
  if (type === "rotulos") {
    const callouts = pick(data, ["diseno", "subtitulo_tam"]);
    if (data.paleta) callouts.paleta = { ...presetBlock(current.callouts?.paleta), fijados: presetBlock(presetBlock(data.paleta).fijados) };
    return { callouts };
  }
  const voice = pick(data, catalog.voz.claves);
  const language = current.brief?.idioma_salida;
  if (language) voice.idioma = language;
  return { voz: voice };
}
