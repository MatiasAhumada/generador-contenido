import { benchmarkIdeas, effortOrder, qualityFloor } from "@/constants/codex-benchmark.constant";
import type { CodexModel, GenerationChoice } from "@/interfaces/connection.interface";
import { z } from "zod";
import { variantSchema } from "@/schemas/codex-benchmark.schema";
import { StageFailure } from "@/server/errors/job-errors";

function effortRank(effort: string) {
  const rank = effortOrder.indexOf(effort);
  if (rank < 0) throw new StageFailure("CODEX_EFFORT_UNKNOWN", "No se puede ordenar el esfuerzo.");
  return rank;
}

function plan(models: CodexModel[], choice: GenerationChoice) {
  const model = models.find((candidate) => candidate.model === choice.modelo);
  if (!model) throw new StageFailure("CODEX_MODEL_UNAVAILABLE", "Modelo fuera del catálogo.");
  const supported = model.supportedReasoningEfforts.map(({ reasoningEffort }) => reasoningEffort);
  if (!supported.includes(choice.esfuerzo)) throw new StageFailure("CODEX_EFFORT_UNAVAILABLE", "Esfuerzo no admitido.");
  const rank = effortRank(choice.esfuerzo);
  const routine = supported.filter((effort) => effortOrder.includes(effort) && effortRank(effort) <= effortRank("medium"))
    .sort((left, right) => effortRank(right) - effortRank(left))[0];
  if (rank > effortRank("medium") && !routine) throw new StageFailure("CODEX_NO_ROUTINE", "Falta un esfuerzo moderado.");
  return benchmarkIdeas.map(({ task }) => {
    if (task === "guion" && rank > effortRank("medium")) return { ...choice, esfuerzo: routine };
    return choice;
  });
}

export function benchmarkPlans(models: CodexModel[], current: GenerationChoice, alternative: GenerationChoice) {
  const plans = [plan(models, current), plan(models, alternative)];
  if (current.modelo === alternative.modelo && effortRank(current.esfuerzo) >= effortRank(alternative.esfuerzo)) {
    throw new StageFailure("CODEX_NO_UPGRADE", "Elegí otro modelo o más esfuerzo.");
  }
  return plans;
}

const summary = variantSchema.transform((samples) => {
  const routine = samples.find((_, index) => benchmarkIdeas[index].task === "guion")?.choice;
  const complex = samples.find((_, index) => benchmarkIdeas[index].task !== "guion")?.choice;
  if (!routine || !complex || samples.some(({ choice }, index) => {
    if (choice.modelo !== complex.modelo) return true;
    if (benchmarkIdeas[index].task === "guion") return choice.esfuerzo !== routine.esfuerzo;
    return choice.esfuerzo !== complex.esfuerzo;
  })) throw new StageFailure("BENCHMARK_MIXED", "Configuración inconsistente.");
  const quality = {
    valid: samples.filter(({ script }) => script).length,
    accuracy: samples.filter(({ rating }) => rating?.accuracy).length,
    hook: samples.filter(({ rating }) => rating?.hook).length,
    coherence: samples.filter(({ rating }) => rating?.coherence).length,
  };
  const passed = quality.valid >= qualityFloor.valid && quality.accuracy >= qualityFloor.accuracy
    && quality.hook >= qualityFloor.hook && quality.coherence >= qualityFloor.coherence;
  let tokens: number | null = samples.reduce((sum, sample) => sum + (sample.tokens ?? 0), 0);
  if (samples.some((sample) => !sample.tokens)) tokens = null;
  return { ...quality, passed, tokens, ms: samples.reduce((sum, sample) => sum + sample.ms, 0),
    routine, complex };
});

export function compareBenchmark(document: unknown) {
  const variants = z.tuple([summary, summary]).parse(document);
  const eligible = variants.filter(({ passed }) => passed);
  if (eligible.some(({ tokens }) => !tokens)) return { variants, selected: null };
  eligible.sort((left, right) => Number(left.tokens) - Number(right.tokens) || left.ms - right.ms);
  return { variants, selected: eligible[0] ?? null };
}
