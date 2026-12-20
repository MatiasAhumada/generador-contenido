import { PIPELINE, STEP_KEYS, type StepKey } from "@/constants/pipeline.constant";
import { pythonKeyCompare, signatureFor, type SignedObject } from "./legacy-json";

export interface SignedUnit {
  signature: string | null;
  outputs: SignedObject;
}

export interface SignedStep {
  params: SignedObject;
  active: number | null;
  signature: string | null;
  ownSignature: string | null;
  units: Map<string, SignedUnit>;
  invalidated: string[];
}

export function descendants(start: StepKey): StepKey[] {
  const affected = new Set<StepKey>([start]);
  for (const key of STEP_KEYS) {
    if (PIPELINE[key].dependencies.some((dependency) => affected.has(dependency))) affected.add(key);
  }
  return STEP_KEYS.filter((key) => key !== start && affected.has(key));
}

export function pipelineSignatures(steps: Map<StepKey, SignedStep>) {
  const declared = new Map<StepKey, Set<string>>();
  const globalCache = new Map<string, string>();
  const unitCache = new Map<string, string>();
  const stepCache = new Map<string, string>();

  for (const key of STEP_KEYS) {
    const unitParams = steps.get(key)?.params.unidades;
    const ids = new Set<string>();
    if (unitParams && !Array.isArray(unitParams) && Object.getPrototypeOf(unitParams) === Object.prototype) {
      for (const unit of Object.keys(unitParams)) ids.add(unit);
    }
    for (const dependency of PIPELINE[key].dependencies) {
      for (const unit of declared.get(dependency) ?? []) ids.add(unit);
    }
    declared.set(key, ids);
  }

  function global(key: StepKey, withCorrections = true): string {
    const cacheKey = JSON.stringify([key, withCorrections]);
    const cached = globalCache.get(cacheKey);
    if (cached) return cached;
    const params = { ...steps.get(key)?.params };
    delete params.unidades;
    if (!withCorrections && key === "guion") { delete params.bloques; delete params.direccion_escenas; }
    const parts = [`p:${signatureFor(params)}`];
    for (const dependency of PIPELINE[key].dependencies) parts.push(`g:${global(dependency)}`);
    const signature = signatureFor(parts);
    globalCache.set(cacheKey, signature);
    return signature;
  }

  function unit(key: StepKey, unitKey: string): string {
    const cacheKey = JSON.stringify([key, unitKey]);
    const cached = unitCache.get(cacheKey);
    if (cached) return cached;
    const block = steps.get(key)?.params.unidades;
    let own = null;
    if (block && !Array.isArray(block) && Object.getPrototypeOf(block) === Object.prototype) {
      own = (block as SignedObject)[unitKey] ?? null;
    }
    const parts = [`g:${global(key)}`, `d:${signatureFor(own)}`];
    for (const dependency of PIPELINE[key].dependencies) {
      if (!declared.get(dependency)?.has(unitKey)) continue;
      const output = steps.get(dependency)?.units.get(unitKey);
      let dependencyOutput = "";
      if (output) dependencyOutput = signatureFor([output.signature, output.outputs]);
      parts.push(`u:${unit(dependency, unitKey)}`, `s:${dependencyOutput}`);
    }
    const signature = signatureFor(parts);
    unitCache.set(cacheKey, signature);
    return signature;
  }

  function step(key: StepKey, withCorrections = true): string {
    const cacheKey = JSON.stringify([key, withCorrections]);
    const cached = stepCache.get(cacheKey);
    if (cached) return cached;
    const parts = [`g:${global(key, withCorrections)}`];
    for (const unitKey of units(key)) parts.push(`u:${unitKey}=${unit(key, unitKey)}`);
    for (const dependency of PIPELINE[key].dependencies) {
      const upstream = steps.get(dependency);
      const stamp = signatureFor([upstream?.active ?? null, upstream?.signature ?? null]);
      parts.push(`e:${step(dependency)}`, `s:${stamp}`);
    }
    const signature = signatureFor(parts);
    stepCache.set(cacheKey, signature);
    return signature;
  }

  function units(key: StepKey): string[] {
    return Array.from(declared.get(key) ?? []).sort(pythonKeyCompare);
  }

  function staleUnits(key: StepKey): string[] {
    const saved = steps.get(key);
    return units(key).filter((unitKey) =>
      saved?.invalidated.includes(unitKey) || saved?.units.get(unitKey)?.signature !== unit(key, unitKey));
  }

  function status(key: StepKey): string {
    const saved = steps.get(key);
    if (!saved?.active) {
      return PIPELINE[key].dependencies.some((dependency) => !steps.get(dependency)?.active) ? "bloqueado" : "pendiente";
    }
    if (saved.ownSignature) {
      if (saved.ownSignature !== step(key, false)) return "obsoleto";
    } else if (saved.signature !== step(key)) {
      return "obsoleto";
    }
    return staleUnits(key).length ? "obsoleto" : "listo";
  }

  return { step, unit, units, staleUnits, status };
}
