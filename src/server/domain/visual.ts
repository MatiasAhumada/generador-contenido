import { z } from "zod";
import { presetIdSchema } from "./project-input";
import { jsonObjectSchema, type JsonObject } from "./json";
import { motionScene } from "@/schemas/motion.schema";
import { cartoonAnimation } from "@/schemas/automatic-short.schema";

export const imageModels = {
  "bytedance-seed/seedream-5-0-flash": { nombre: "Seedream 5.0 Flash", referencias: 14, prices: { "1K": "0.018", "2K": "0.018" }, formato: null },
  "bytedance-seed/seedream-4.5": { nombre: "Seedream 4.5", referencias: 14, prices: { "1K": "0.04", "2K": "0.04" }, formato: null },
  "black-forest-labs/flux-3-image-klein": { nombre: "FLUX 3 Image Klein", referencias: 10, prices: { "1K": "0.009", "2K": "0.014" }, formato: "png" },
} as const;

export const DEFAULT_IMAGE_MODEL = "bytedance-seed/seedream-5-0-flash";
const imageModel = z.enum([DEFAULT_IMAGE_MODEL, "bytedance-seed/seedream-4.5", "black-forest-labs/flux-3-image-klein"]);
const relative = z.string().min(1).max(500);
export const referenceIds = z.array(relative).max(14);
const instruction = z.string().trim().max(3000);
const styleText = z.string().trim().max(10_000);
export const directions = z.record(presetIdSchema, instruction);
export const visualProposal = z.enum(["direccion", "redactor", "cartelas", "conservacion"]);
export const cardSchema = z.union([z.string().trim().min(1).max(160).transform((titulo) => ({ titulo, subtitulo: "" })),
  z.object({ titulo: z.string().trim().min(1).max(160), subtitulo: z.string().trim().max(240).default("") })]);
export const cards = z.record(presetIdSchema, cardSchema);
export const unitSettings = z.record(z.string(), jsonObjectSchema);
export function unitsOf(input: unknown) {
  return unitSettings.safeParse(input).data ?? {};
}

export function unitFor(units: Record<string, JsonObject>, id: string) {
  return units[id] ?? units[`escena:${id}`] ?? {};
}

export function visualFeedback(value: unknown): string[] {
  const notes = z.array(z.object({ texto: z.string().default(""), zonas: z.string().default("") })).safeParse(value);
  if (!notes.success) return [];
  return notes.data.slice(-8).map((note) => [note.texto, note.zonas].filter(Boolean).join(" · ")).filter(Boolean);
}
export const imageSettings = z.object({
  modelo_openrouter: imageModel.default(DEFAULT_IMAGE_MODEL), calidad: z.enum(["low", "medium", "high", "auto"]).default("low"),
  instrucciones: styleText.default(""), guia: styleText.default(""), referencias: referenceIds.default([]),
  moodboardRevision: z.string().regex(/^(?:[a-f0-9]{64})?$/).default(""),
  direccion: directions.default({}), redactor: directions.default({}), cartelas: cards.default({}),
  catalogo: z.record(z.string(), z.json()).default({}),
});

export function imageOptions(input: Record<string, unknown>) {
  const refs = z.array(z.union([relative, z.object({ ruta: relative })])).max(14).safeParse(input.referencias);
  const references = refs.data?.map((path) => relative.safeParse(path).data ?? z.object({ ruta: relative }).parse(path).ruta);
  const normalized = imageSettings.parse({ ...input,
    referencias: references ?? input.referencias,
    modelo_openrouter: input.modelo_openrouter ?? imageModel.safeParse(input.modelo).data });
  const resolution = normalized.calidad === "low" ? "1K" : "2K";
  const model = imageModels[normalized.modelo_openrouter];
  return { ...normalized, resolution: resolution as "1K" | "2K", unitPrice: model.prices[resolution], model };
}

const seconds = z.number().finite().min(0).max(7205);
export const transition = z.enum(["corte", "fundido", "negro", "flash-through-white", "wipe-left", "circle-open", "zoom-in"]);
export const cameraWindow = z.tuple([z.number().min(0).max(1), z.number().min(0).max(1),
  z.number().positive().max(1), z.number().positive().max(1)])
  .refine(([x, y, width, height]) => x + width <= 1 && y + height <= 1);
export const cameraMovement = z.object({ ventana_ini: cameraWindow, ventana_fin: cameraWindow });
export type CameraMovement = { ventana_ini: [number, number, number, number]; ventana_fin: [number, number, number, number] };
export const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);
export const graphicPalette = z.object({ texto: color.default("#ffffff"), acento: color.default("#7de3e0"), fondo: color.default("#14253d") });
export const graphicsOptions = z.object({
  subtitulos: z.boolean().default(true), subtitulo_tam: z.number().int().min(14).max(100).default(34),
  paleta: graphicPalette.default({ texto: "#ffffff", acento: "#7de3e0", fondo: "#14253d" }),
  transicion: transition.default("corte"),
  rotulos: z.record(presetIdSchema, z.string().trim().max(100)).default({}),
});
const volume = z.number().min(0).max(1);
export const soundSource = z.object({ proveedor: z.enum(["jamendo", "freesound"]), id: z.string().min(1).max(100),
  titulo: z.string().max(200), artista: z.string().max(200), licencia: z.string().max(500),
  atribucion: z.string().max(500), origen: z.url(), archivo: relative });
export const soundtrack = z.object({ activo: z.boolean().default(true), musica: relative.nullish(), volumen: volume.default(0.15),
  efectos: z.array(z.object({ archivo: relative, t: seconds, volumen: volume.default(0.25) })).max(32).default([]),
  fuentes: z.array(soundSource).max(32).default([]) });
export const renderSettings = z.object({
  ancho: z.number().int().min(240).max(1920).multipleOf(2).optional(), alto: z.number().int().min(240).max(1920).multipleOf(2).optional(),
  fps: z.number().int().min(6).max(60).default(30),
  cierre: z.boolean().optional(), sonido: soundtrack.default({ activo: true, volumen: 0.15, efectos: [], fuentes: [] }),
});

export function renderOptions(input: Record<string, unknown>) {
  const historical = z.tuple([z.number(), z.number()]).safeParse(input.resolucion).data;
  const active = z.boolean().safeParse(input.sonido);
  return renderSettings.parse({ ...input, cierre: input.cierre ?? input.cierre_delta,
    ancho: input.ancho ?? historical?.[0], alto: input.alto ?? historical?.[1],
    ...(active.success && { sonido: { activo: active.data } }) });
}
export const sceneSchema = z.object({ id: presetIdSchema, bloque: presetIdSchema, t_in: seconds, t_out: seconds,
  texto: z.string().max(80_000), direccion: instruction, imagen: relative.optional(), cartela: cardSchema.optional(),
  movimiento: cameraMovement.optional(),
  animacion: z.union([motionScene.extend({ entorno: z.enum(["local", "estudio"]) }), cartoonAnimation]).optional(),
  clip: relative.optional(), clip_duracion: z.number().positive().max(60).optional(),
  referencia_huella: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  huella: z.string().regex(/^[a-f0-9]{64}$/), checksum: z.string().regex(/^[a-f0-9]{64}$/).optional(),
});
export const timedCaption = z.object({ t_in: seconds, t_out: seconds, texto: z.string().min(1).max(200) });
export const composition = sceneSchema.extend({ subtitulos: z.array(timedCaption).max(1200), transicion: transition, rotulo: z.string().max(100) });
export type Scene = z.output<typeof sceneSchema>;
export type Composition = z.output<typeof composition>;
