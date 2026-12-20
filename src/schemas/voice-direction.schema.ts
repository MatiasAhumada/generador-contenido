import { z } from "zod";

export const voiceBeat = z.object({ intencion: z.enum(["natural", "sorpresa", "mas_bajo", "alivio"]),
  pausa_antes: z.number().min(0).max(0.45), pausa_despues: z.number().min(0).max(0.8), ritmo: z.number().min(0.9).max(1.1),
  frases: z.array(z.object({ texto: z.string().trim().min(1), intencion: z.enum(["natural", "sorpresa", "mas_bajo", "alivio"]), pausa_despues: z.number().min(0).max(0.6) })).max(3),
}).strict();
export type VoiceBeat = z.output<typeof voiceBeat>;
