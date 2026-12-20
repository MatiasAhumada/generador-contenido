import { z } from "zod";

export const referenceUpload = z.object({ imagen: z.string().regex(/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/).max(1_500_000) }).strict();
export const visualCard = z.object({ version: z.literal(1), principal: z.string().min(1).max(1200),
  rasgos: z.string().min(1).max(1500), vestuario: z.string().max(1000), entorno: z.string().min(1).max(1200),
  paleta: z.array(z.string().regex(/^#[0-9a-fA-F]{6}$/)).min(1).max(8), estilo: z.string().min(1).max(800),
  iluminacion: z.string().min(1).max(800), mantener: z.array(z.string().min(1).max(500)).min(1).max(12),
}).strict();
export const visualReference = z.object({ checksum: z.string().regex(/^[a-f0-9]{64}$/), path: z.string().regex(/^referencias\/[a-f0-9]{64}\.webp$/),
  estado: z.enum(["pendiente", "analizando", "lista", "error"]), ficha: visualCard.optional(), motivo: z.string().max(500).optional(), simulado: z.boolean().optional(),
});
export type VisualCard = z.output<typeof visualCard>;
export type VisualReference = z.output<typeof visualReference>;
