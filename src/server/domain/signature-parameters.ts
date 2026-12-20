import type { StepKey } from "@/constants/pipeline.constant";
import { canonicalJson, type SignedObject, type SignedValue } from "./legacy-json";

export function signatureParameters(key: StepKey, current: SignedObject, reference: SignedObject): SignedObject {
  if (key !== "guion") return current;
  const aligned = { ...current };
  for (const [field, fallback] of [["guion_propio", false], ["prompt_general", ""]] as const) {
    let value: SignedValue = fallback;
    let prior: SignedValue = fallback;
    if (Object.hasOwn(current, field)) value = current[field];
    if (Object.hasOwn(reference, field)) prior = reference[field];
    if (canonicalJson(value) !== canonicalJson(prior)) continue;
    if (Object.hasOwn(reference, field)) aligned[field] = reference[field];
    else delete aligned[field];
  }
  return aligned;
}
