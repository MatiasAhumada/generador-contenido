import { z } from "zod";
export const storyStyle = z.enum(["clasico", "historia_dinamica"]);
export type StoryStyle = z.output<typeof storyStyle>;
export const STORY_STYLES = [{ value: "historia_dinamica", label: "Historia dinámica" }, { value: "clasico", label: "Clásico" }] as const;
export const storyBeats = z.object({ gancho_0_2s: z.string().min(1).max(800), problema_sin_sonido: z.string().min(1).max(800), cortes_con_intencion: z.string().min(1).max(800), resolucion_visible: z.string().min(1).max(800), cta_comercial: z.literal(false) }).strict();
export const clipPolicy = z.enum(["auto", "graficos"]);
