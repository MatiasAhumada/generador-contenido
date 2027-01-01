import { STORY_SECONDS } from "@/constants/story.constant";
import { speechModel } from "./speech.schema";
import { storyStyle } from "./story-style.schema";
import { z } from "zod";
import type { ShortPlan, ShortProfile } from "@/interfaces/short.interface";
import { effortSchema, modelSchema } from "@/server/domain/job";
import { castUploads } from "./cast.schema";
import { referenceUpload } from "./visual-reference.schema";
export const shortDuration = z.union([z.literal(30), z.literal(45), z.literal(60)]);
export const shortStyle = z.enum(["editorial", "3d", "comic"]);
export const shortProfileSchema: z.ZodType<ShortProfile> = z.object({ version: z.literal(1), duration: shortDuration, style: shortStyle });
export const shortRequestSchema = z.object({
  idea: z.string().trim().min(12, "Contá tu idea en al menos 12 caracteres.").max(4000),
  premium: z.strictObject({ bases: z.union([z.literal(4), z.literal(6)]).default(6) }).optional(),
  duracion: shortDuration, estilo: shortStyle, modelo: modelSchema.optional(), esfuerzo: effortSchema.optional(),
  movimiento: z.enum(["hibrido", "capas", "ilustraciones"]).optional(),
  preset_narrativo: storyStyle.optional(), referencia: referenceUpload.optional(), elenco: castUploads.optional(),
  flujo_idea_v2: z.boolean().optional(), voz: z.object({ modo: z.enum(["automatica", "manual"]), proveedor: z.literal("openrouter").optional(), modelo: speechModel.optional(), id: z.string().max(128).optional() }).strict().optional(),
}).strict().refine(request => !request.premium || (request.flujo_idea_v2 && request.estilo === "comic" && request.duracion === STORY_SECONDS && !request.movimiento),
  "La caricatura premium requiere cómic automático de 45 segundos.").refine((request) => request.movimiento !== "hibrido" || request.duracion === 30, "El modo híbrido está disponible para shorts de 30 segundos.").refine((request) => !request.referencia || request.movimiento === "hibrido", "La foto requiere Híbrido automático.").refine(request => !request.elenco?.length || (request.movimiento === "hibrido" && !request.referencia), "El elenco requiere Híbrido automático. Usá referencias individuales en lugar de una foto general.");
export const studioShortRequest = shortRequestSchema.transform(request => {
  if (!request.flujo_idea_v2) return request;
  return { ...request, duracion: STORY_SECONDS };
});

export const shortPlanSchema: z.ZodType<ShortPlan> = z.strictObject({
  investigacion: z.strictObject({ resumen: z.string().min(1).max(6000),
    fuentes: z.array(z.strictObject({ titulo: z.string().min(1).max(240), url: z.url({ protocol: /^https?$/ }), aporte: z.string().max(1000) })).max(10),
    avisos: z.array(z.string().max(1000)).max(10), simulada: z.boolean().default(false) }),
  bloques: z.array(z.strictObject({ id: z.string().regex(/^B\d{3}$/), texto: z.string().min(1),
    direccion: z.string().min(1).max(2500), camara: z.enum(["acercar", "alejar", "panorama"]) })).min(2).max(12),
  publicacion: z.strictObject({ titulo: z.string().min(1).max(100), descripcion: z.string().max(4000), hashtags: z.array(z.string().max(80)).max(10) }),
  musica: z.strictObject({ bpm: z.number().int().min(65).max(140), notas: z.array(z.number().int().min(36).max(84)).min(4).max(8), caracter: z.string().max(500) }),
});
export function shortPlanResponseSchema(schema: z.ZodType = shortPlanSchema) {
  return z.toJSONSchema(schema, { target: "draft-7", override: ({ jsonSchema }) => {
    if (jsonSchema.format === "uri") delete jsonSchema.format;
    delete jsonSchema.default;
  } });
}
