import { z } from "zod";

export const motionAction = z.enum(["entrega", "notificacion", "registro", "respuesta", "rebobinado", "revelacion"]);
export const motionScene = z.object({
  id: z.string().regex(/^S\d{3}$/), accion: motionAction,
  titulo: z.string().trim().min(1).max(48), mensaje: z.string().trim().max(100),
  antes: z.number().int().min(0).max(999), despues: z.number().int().min(0).max(999),
  beat: z.number().min(0.5).max(3.5),
  actuacion: z.enum(["natural", "sorpresa", "incredulidad", "alivio"]).default("natural"),
  intensidad: z.number().min(0.25).max(1.5).default(0.8), ritmo: z.number().min(0.8).max(1.2).default(1),
}).strict();
export const motionPlan = z.object({ version: z.literal(1), aprobado: z.literal(true),
  entorno: z.enum(["local", "estudio"]), escenas: z.array(motionScene).min(1).max(12),
}).strict().refine((plan) => new Set(plan.escenas.map((scene) => scene.id)).size === plan.escenas.length, "Las escenas no pueden repetirse.");
export type MotionScene = z.output<typeof motionScene>;
export type MotionPlan = z.output<typeof motionPlan>;
export const MOTION_ACTIONS = [
  { value: "entrega", label: "Entregar un objeto" }, { value: "notificacion", label: "Recibir una notificación" },
  { value: "registro", label: "Registrar y cambiar un estado" }, { value: "respuesta", label: "Responder con alivio" },
  { value: "rebobinado", label: "Rebobinar la acción" }, { value: "revelacion", label: "Presentar un objeto" },
] as const;

export function motionDraft(count: number): MotionPlan {
  return { version: 1, aprobado: true, entorno: "local", escenas: Array.from({ length: count }, (_, index) => ({
    id: `S${String(index + 1).padStart(3, "0")}`, accion: MOTION_ACTIONS[index % MOTION_ACTIONS.length].value,
    titulo: `Escena ${index + 1}`, mensaje: "", antes: 1, despues: 0, beat: 1.5,
    actuacion: index % 6 === 1 ? "incredulidad" : index % 6 === 3 ? "alivio" : "natural", intensidad: 0.8, ritmo: 1,
  })) };
}
