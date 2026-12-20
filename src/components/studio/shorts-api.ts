import { z } from "zod";
import type { ShortSummary } from "@/interfaces/short.interface";
import { shortStyle } from "@/schemas/short.schema";
import { detailSchema, jobSchema, localMedia } from "./api";

export const shortListSchema: z.ZodType<{ shorts: ShortSummary[]; siguiente: number | null }> = z.object({ shorts: z.array(z.object({
  id: z.string(), nombre: z.string(), idea: z.string(), duracion: z.number().positive().max(7200), estilo: shortStyle,
  actualizado: z.string(), portada: localMedia.nullish(), video: detailSchema.shape.video, trabajo: jobSchema.nullable(),
})), siguiente: z.number().nullable() });
export const createdShortSchema = z.object({ proyecto: z.object({ id: z.string() }) });
