import { productionPlan, localSeconds } from "@/schemas/production-plan.schema";
import { shortStyle, shortDuration } from "@/schemas/short.schema";
import { localDuration, animationStyles } from "@/constants/animation.constant";
import { StageFailure } from "@/server/errors/job-errors";
import type { ProductionTarget } from "@/types/production.type";
import { localAdapters } from "./local-animation";
import { asJsonObject } from "./json";
import { z } from "zod";

function invalid(): never {
  throw new StageFailure("SHORT_PLAN_INVALID", "Revisá la modalidad, el motor y los recursos del plan de producción.");
}

export function productionTarget(config: unknown): ProductionTarget {
  const settings = asJsonObject(config);
  const profile = asJsonObject(settings.shorts ?? {});
  if (profile.modalidad === "local" || (!Object.hasOwn(profile, "modalidad") && !Object.hasOwn(profile, "duration"))) {
    return {
      modalidad: "local", estilo: z.enum(animationStyles).default("cartoon").parse(profile.style),
      duracion_s: localSeconds.default(localDuration.target).parse(profile.duration),
    };
  }
  if (Object.hasOwn(profile, "modalidad") && profile.modalidad !== "premium") invalid();
  return {
    modalidad: "premium", estilo: shortStyle.default("editorial").parse(profile.style),
    duracion_s: shortDuration.default(30).parse(profile.duration),
  };
}

function parsePlan(raw: unknown) {
  const parsed = productionPlan.safeParse(raw);
  if (!parsed.success) invalid();
  return parsed.data;
}

export function requireAvailableTarget(target: ProductionTarget) {
  if (target.modalidad === "local" && !localAdapters[target.estilo].enabled) invalid();
}

function matchTarget(mode: ProductionTarget, target: ProductionTarget) {
  if (mode.modalidad !== target.modalidad || mode.estilo !== target.estilo
    || mode.duracion_s !== target.duracion_s) invalid();
}

export function compileProduction(raw: unknown, target: ProductionTarget) {
  requireAvailableTarget(target);
  return compileNarration(raw, target);
}

export function compileNarration(raw: unknown, target: ProductionTarget) {
  const plan = parsePlan(raw);
  if (plan.produccion.version !== 2) invalid();
  matchTarget(plan.produccion, target);
  return { plan, blocks: plan.guion.bloques, scenes: plan.direccion.escenas };
}

export function readProduction(outputs: Record<string, unknown>) {
  if (!Object.hasOwn(outputs, "produccion")) return null;
  const plan = parsePlan({
    idea: outputs.idea, produccion: outputs.produccion, guion: outputs.short_plan,
    direccion: outputs.direccion_automatica, voz_principal: outputs.voz_principal,
  });
  if (plan.produccion.version === 1) return { plan, modalidad: "premium", historico: true };
  return { plan, modalidad: plan.produccion.modalidad, historico: false };
}

export function requirePremiumProduction(outputs: Record<string, unknown>, config: unknown) {
  const mode = readProduction(outputs)?.plan.produccion;
  if (!mode || mode.version !== 2 || mode.modalidad !== "premium") invalid();
  matchTarget(mode, productionTarget(config));
}
