import { z } from "zod";

export const characterDirection = z.object({ version: z.literal(1), accion: z.literal("entrada_reaccion"),
  tiempos: z.object({ entrada: z.number().min(0.8).max(1.8), frenada: z.number().min(1.9).max(2.3), reaccion: z.number().min(2.4).max(3.1), asentamiento: z.number().min(3.8).max(4.5) }).strict(),
  pose: z.enum(["sorpresa", "alivio"]), intensidad: z.number().min(0.5).max(1.3),
  camara: z.object({ desplazamiento: z.number().min(-25).max(25), acercamiento: z.number().min(1).max(1.12) }).strict(),
}).strict();
export type CharacterDirection = z.output<typeof characterDirection>;
export const defaultCharacterDirection: CharacterDirection = { version: 1, accion: "entrada_reaccion", tiempos: { entrada: 1.6, frenada: 2, reaccion: 2.6, asentamiento: 4.2 }, pose: "sorpresa", intensidad: 1, camara: { desplazamiento: 18, acercamiento: 1.06 } };
