import { storyStyle, storyBeats } from "./story-style.schema";
import { z } from "zod";
import { motionDraft, motionScene, motionPlan } from "./motion.schema";
import { shortPlanSchema } from "./short.schema";
import { voiceBeat } from "./voice-direction.schema";
import { castAssignments, castSchema } from "./cast.schema";
import { visualCard } from "./visual-reference.schema";
export const hybridScene = motionScene.extend({
  clip: z.boolean(), prioridad: z.number().int().min(0).max(100), motivo: z.string().min(1).max(500),
  anticipacion: z.string().min(1).max(400), accion_central: z.string().min(1).max(600), reaccion: z.string().min(1).max(400),
  voz: voiceBeat,
});
export const hybridDirectionOutput = z.object({ version: z.literal(1), entorno: z.enum(["local", "estudio"]),
  continuidad: z.object({ personaje: z.string().min(1).max(1000), utileria: z.string().min(1).max(1000), estilo: z.string().min(1).max(1000) }),
  escenas: z.array(hybridScene).length(6),
}).strict().refine((plan) => plan.escenas.filter((scene) => scene.clip).length <= 2 && plan.escenas.every((scene, i) => scene.id === `S${String(i + 1).padStart(3, "0")}`), "El plan requiere seis escenas ordenadas y como máximo dos clips.");
export const castDirectionOutput = hybridDirectionOutput.safeExtend({ reparto: castAssignments });
export const dynamicDirectionOutput = hybridDirectionOutput.safeExtend({ historia: storyBeats });
export const dynamicCastDirectionOutput = castDirectionOutput.safeExtend({ historia: storyBeats });
export const dynamicHybridResponse = z.object({ guion: shortPlanSchema, direccion: dynamicDirectionOutput }).strict();
export const dynamicCastHybridResponse = z.object({ guion: shortPlanSchema, direccion: dynamicCastDirectionOutput }).strict();
export const castHybridResponse = z.object({ guion: shortPlanSchema, direccion: castDirectionOutput }).strict();
export const hybridDirection = hybridDirectionOutput.safeExtend({ preset_narrativo: storyStyle.optional(), historia: storyBeats.optional(), guion_huella: z.string().regex(/^[a-f0-9]{64}$/).optional(), reparto: castAssignments.optional(), elenco: castSchema.optional(), referencia: z.object({ checksum: z.string().regex(/^[a-f0-9]{64}$/), ficha: visualCard }).optional() });
export const hybridResponse = z.object({ guion: shortPlanSchema, direccion: hybridDirectionOutput }).strict();
export type HybridDirection = z.output<typeof hybridDirection>;
export function fallbackMotionPlan(direction: HybridDirection) {
  return motionPlan.parse({ version: 1, aprobado: true, entorno: direction.entorno,
    escenas: direction.escenas.map((scene) => ({ id: scene.id, accion: scene.accion, titulo: scene.titulo, mensaje: scene.mensaje, antes: scene.antes,
      despues: scene.despues, beat: scene.beat, actuacion: scene.actuacion, intensidad: scene.intensidad, ritmo: scene.ritmo })) });
}
export function fixtureHybridDirection(clips = 2): HybridDirection {
  return hybridDirection.parse({ version: 1, entorno: "local", continuidad: { personaje: "Una misma persona con delantal violeta.", utileria: "La misma caja amarilla.", estilo: "Motion graphics 2D, local crema, cámara fija." },
    escenas: motionDraft(6).escenas.map((scene, index) => ({ ...scene, clip: index < clips, prioridad: 90 - index * 10,
      motivo: "Una acción legible sin voz, con continuidad de personaje.", anticipacion: "Mira hacia el objeto antes de actuar.", accion_central: "La acción central cambia el estado de la historia.", reaccion: "Reacciona y se asienta después del beat.",
      voz: { intencion: "natural", pausa_antes: 0.1, pausa_despues: 0.2, ritmo: 1, frases: [] } })) });
}
