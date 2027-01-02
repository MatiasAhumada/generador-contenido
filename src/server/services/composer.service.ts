import type { ComposerTarget } from "@/types/composer.type";
import { localDuration } from "@/constants/animation.constant";
import { STORY_SECONDS } from "@/constants/story.constant";
import { fixtureVoiceRates } from "@/constants/production-cost.constant";
import { getPrisma } from "@/lib/prisma";
import { providerMode } from "@/server/config/worker";
import { localAdapters } from "@/server/domain/local-animation";
import { calculateBrief } from "@/server/pipeline/text";
import { speechRate } from "@/server/repository/accounting.repository";
import { imageOptions } from "@/server/domain/visual";
import { referenceImageQuote } from "@/server/providers/reference-image";
import { spendingPolicy, withFee } from "@/server/domain/spending";
import { decimalUsd, usdMicros, voiceCost } from "@/server/domain/money";


async function visualEstimate(studio: string, target: ComposerTarget, simulated: boolean, signal: AbortSignal) {
  if (target.modalidad === "local") return { cost: 0n, rates: [] };
  const model = imageOptions({}).modelo_openrouter;
  const rates = await Promise.all([0, 1].map(async references => {
    if (simulated) return "0.018";
    return (await referenceImageQuote(studio, model, signal, references)).quote?.totalUsd;
  }));
  const [first, next] = rates;
  if (!first || !next) return null;
  const fee = spendingPolicy().feeBps;
  return { cost: usdMicros(withFee(first, fee)) + BigInt(target.bases - 1) * usdMicros(withFee(next, fee)), rates: [first, next] };
}

export async function estimateCreation(studio: string, target: ComposerTarget, signal: AbortSignal) {
  const simulado = providerMode() === "fixture";
  const disponible = target.modalidad === "premium" || localAdapters[target.estilo].enabled;
  let duration: number = STORY_SECONDS;
  if (target.modalidad === "local") duration = localDuration.target;
  const brief = calculateBrief({ formato: "vertical", duracion_objetivo_s: duration });
  let rate = fixtureVoiceRates.get(target.modelo) ?? null;
  if (!simulado) rate = await speechRate(getPrisma(), studio, target.modelo);
  const images = await visualEstimate(studio, target, simulado, signal);
  if (!rate || images == null) return { disponible, simulado, total: null, rates: [] };
  const voice = withFee(voiceCost(rate, brief.palabras_maximo * 7), spendingPolicy().feeBps);
  return { disponible, simulado, rates: images.rates, total: decimalUsd(usdMicros(voice) + images.cost) };
}
