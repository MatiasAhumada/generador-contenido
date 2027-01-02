import type { ComposerTarget, ComposerEstimate } from "@/types/composer.type";
import { z } from "zod";
import { animationStyles } from "@/constants/animation.constant";
import { speechModel } from "./speech.schema";

export const composerTarget: z.ZodType<ComposerTarget> = z.discriminatedUnion("modalidad", [
  z.strictObject({ modalidad: z.literal("local"), estilo: z.enum(animationStyles), modelo: speechModel }),
  z.strictObject({ modalidad: z.literal("premium"), bases: z.union([z.literal(4), z.literal(6)]), modelo: speechModel }),
]);

export const composerEstimate: z.ZodType<ComposerEstimate> = z.object({
  rates: z.array(z.string()), total: z.string().nullable(), disponible: z.boolean(), simulado: z.boolean(),
});
