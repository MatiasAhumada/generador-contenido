import { z } from "zod";
import { benchmarkIdeas } from "@/constants/codex-benchmark.constant";
import { generationChoiceSchema } from "./connection.schema";

const line = z.string().trim().min(1);
export const scriptSchema = z.strictObject({ gancho: line, desarrollo: line, cierre: line });
const rating = z.strictObject({ accuracy: z.boolean(), hook: z.boolean(), coherence: z.boolean() });
const sample = z.object({
  id: line, choice: generationChoiceSchema, ms: z.number().nonnegative(), tokens: z.int().positive().nullable(),
}).and(z.union([
  z.object({ script: scriptSchema, rating }),
  z.object({ script: z.null(), rating: z.null() }),
]));

export const variantSchema = z.array(sample).length(benchmarkIdeas.length).refine(
  (samples) => samples.every(({ id }, index) => id === benchmarkIdeas[index].id),
);
