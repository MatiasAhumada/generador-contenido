import { z } from "zod";

export const ideaResponse = z.strictObject({ idea: z.string().trim().min(12).max(500) });
export const storyKind = z.strictObject({ tipo: z.enum(["ficcion", "hechos", "bloqueado"]) });
export const storyReview = storyKind.extend({
  dictamen: z.enum(["aprobado", "contradiccion", "sin_respaldo", "repetido", "inseguro"]),
  giro: z.string(),
  afirmaciones: z.array(z.strictObject({
    bloque: z.string(),
    texto: z.string().trim().min(1),
    fuentes: z.array(z.strictObject({
      indice: z.number().int().nonnegative(),
      editor: z.string().trim().min(1),
    })).min(2).max(10),
  })).max(50),
});

export const publishedReview = storyReview.extend({
  tipo: z.enum(["ficcion", "hechos"]),
  dictamen: z.literal("aprobado"),
  gancho: z.string(), desarrollo: z.string(), cierre: z.string(),
});
