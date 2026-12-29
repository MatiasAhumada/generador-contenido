import { z } from "zod";
import { asJsonObject } from "./json";
import { signatureFor } from "./legacy-json";
import { productionTarget } from "./production-plan";
import { StageFailure } from "@/server/errors/job-errors";
import { spendingPolicy } from "./spending";

type SpendingProject = { config: unknown; steps: { key: string; params: unknown }[] };

export function spendingMode(raw: unknown) {
  const config = asJsonObject(raw);
  if (!config.shorts && !config.flujo_idea_v2) return "premium";
  return productionTarget(config).modalidad;
}

export function spendingSignature(project: SpendingProject) {
  const config = asJsonObject(project.config);
  const voice = project.steps.find(step => step.key === "voz");
  return signatureFor({
    mode: spendingMode(config), profile: config.shorts ?? null,
    selection: config.voz_automatica ?? null, voice: asJsonObject(voice?.params ?? {}),
    fee: spendingPolicy().feeBps,
  });
}

export function assertPurchase(project: SpendingProject, signature: unknown, step: string) {
  if (step !== "voz" && spendingMode(project.config) === "local") {
    throw new StageFailure("LOCAL_VISUAL_DISABLED", "La producción local no admite compras de imagen ni video.");
  }
  if (spendingSignature(project) !== signature) {
    throw new StageFailure("QUOTE_CHANGED", "Cambió la configuración de producción. Volvé a cotizar.");
  }
}

const narration = z.array(z.object({ texto: z.string().trim().min(1) })).min(1);

export function narrationCharacters(blocks: unknown) {
  const parsed = narration.safeParse(blocks);
  if (!parsed.success) return 0;
  return parsed.data.reduce((count, block) => count + Array.from(block.texto).length, 0);
}
