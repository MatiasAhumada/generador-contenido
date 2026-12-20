import { z } from "zod";
import { EDITOR_LIMITS } from "@/constants/editor.constant";
import { PROJECT_FORM_LIMITS } from "@/constants/project.constant";

export const materialFields = z.object({ titulo: z.string().max(EDITOR_LIMITS.title), texto: z.string().trim().min(1, "Agregá el texto de referencia.").max(EDITOR_LIMITS.source) });
export const briefFields = z.object({
  duracion_objetivo_s: z.number().int("Ingresá segundos enteros.").min(PROJECT_FORM_LIMITS.minDuration, "La duración mínima es de 10 segundos.").max(PROJECT_FORM_LIMITS.maxDuration, "La duración máxima es de 7200 segundos."),
  formato: z.enum(["vertical", "horizontal"]), idioma_salida: z.string().trim().regex(/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/, "Usá un código de idioma, por ejemplo es o es-AR."), instrucciones: z.string().max(EDITOR_LIMITS.instructions),
});
export const scriptFields = z.object({ modelo: z.string().trim().regex(/^(?:haiku|sonnet|opus|gpt-[a-z0-9][a-z0-9.-]{0,63})$/, "Ingresá un identificador de modelo válido."), esfuerzo: z.enum(["low", "medium", "high", "xhigh", "max"]), prompt_general: z.string().max(EDITOR_LIMITS.instructions), guion_propio: z.boolean() });
export const rewriteFields = z.object({ bloque: z.string().min(1), peticion: z.string().trim().min(1, "Describí qué debe cambiar en el bloque.").max(EDITOR_LIMITS.note) });
export const narrationBlock = z.object({ texto: z.string().trim().min(1, "El bloque necesita un texto.").max(EDITOR_LIMITS.instructions) });
export const voiceFields = z.object({ voz_id: z.string().trim().max(EDITOR_LIMITS.voiceId).regex(/^[A-Za-z0-9_-]*$/, "Usá letras, números, guion o guion bajo para el ID de voz."), velocidad: z.enum(["slowest", "slow", "normal", "fast", "fastest"]) });
export const compositionFields = z.object({ subtitulos: z.boolean(), subtitulo_tam: z.number().int("Usá un tamaño entero.").min(14, "El tamaño mínimo es 14.").max(100, "El tamaño máximo es 100."), transicion: z.enum(["corte", "fundido", "negro", "flash-through-white", "wipe-left", "circle-open", "zoom-in"]) });
