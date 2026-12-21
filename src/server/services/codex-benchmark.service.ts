import { z } from "zod";
import { benchmarkIdeas } from "@/constants/codex-benchmark.constant";
import type { GenerationChoice } from "@/interfaces/connection.interface";
import { scriptSchema } from "@/schemas/codex-benchmark.schema";
import { StageFailure } from "@/server/errors/job-errors";
import { codexJson } from "@/server/providers/codex";

const outputSchema = z.toJSONSchema(scriptSchema);

async function measure(studio: string, choice: GenerationChoice, prompt: string, signal: AbortSignal) {
  let tokens: number | null = null;
  const reportTokens = (count: number | null) => { tokens = count; };
  const start = performance.now();
  let response: unknown;
  try {
    response = await codexJson(studio, { model: choice.modelo, effort: choice.esfuerzo, reportTokens },
      prompt, signal, false, outputSchema);
  } catch (error) {
    if (!(error instanceof StageFailure) || error.code !== "CODEX_INVALID_RESPONSE") throw error;
  }
  const script = scriptSchema.safeParse(response).data ?? null;
  return { choice, ms: performance.now() - start, tokens, script, rating: null };
}

export async function collectVariant(studio: string, choices: GenerationChoice[], signal: AbortSignal) {
  const samples = [];
  for (const [index, { id, idea, task }] of benchmarkIdeas.entries()) {
    const prompt = `Escribí en español un short de 40 segundos. Tarea: ${task}. ${idea} Devolvé solo JSON con gancho, desarrollo y cierre.`;
    samples.push({ id, ...await measure(studio, choices[index], prompt, signal) });
  }
  return samples;
}
