import { z } from "zod";
import { jsonObjectSchema } from "./json";

export const slugSchema = z.string().regex(/^[a-z0-9_][a-z0-9_-]{0,179}$/);
export const presetIdSchema = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,179}$/);
export const trashKeySchema = z.string().regex(/^[a-z0-9_][a-z0-9_-]{0,179}__\d{8}T\d{6}(?:_[a-f0-9]+)?$/);
export const projectNameSchema = z.string().trim().min(1).max(120);
export const positiveVersionSchema = z.number().int().positive().max(2_147_483_647);
const ctaMoment = z.object({
  puesto: z.boolean().optional().default(false),
  texto: z.string().trim().transform((text) => text.replace(/\s+/g, " ")).pipe(z.string().max(1500)).optional().default(""),
}).optional().default({ puesto: false, texto: "" });
export const ctaSchema = z.object({
  presentacion: ctaMoment, cta_medio: ctaMoment, cta_final: ctaMoment,
});
export const flagSchema = z.enum(["1", "0", "true", "false", "yes", "no", "on", "off", "t", "f", "y", "n"])
  .transform((value) => ["1", "true", "yes", "on", "t", "y"].includes(value))
  .optional().default(false);

export const projectRequestSchema = z.object({
  nombre: projectNameSchema,
  config: jsonObjectSchema.optional(),
  material: z.string().max(1_000_000).optional(),
  titulo_material: z.string().max(1000).optional(),
  instrucciones: z.string().max(20_000).optional(),
  indicaciones: z.string().max(20_000).optional(),
  duracion_objetivo_s: z.number().int().positive().optional(),
  formato: z.enum(["vertical", "horizontal"]).optional(),
  modelo: z.string().max(100).optional(),
  esfuerzo: z.string().max(50).optional(),
  perfil: z.enum(["delta_corto"]).optional(),
  guion_propio: z.boolean().optional(),
  cta: ctaSchema.optional(),
});

export function projectSlug(name: string): string {
  return name.normalize("NFKD").replace(/[^\x00-\x7F]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
}

export function activeSlot(publicId: string): string {
  return `active:${publicId}`;
}

export function trashSlot(trashKey: string): string {
  return `trash:${trashKey}`;
}
