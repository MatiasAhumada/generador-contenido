import { z } from "zod";
import type { JsonObject } from "./json";

export const settingsInput = z.strictObject({
  calidad_imagen: z.enum(["low", "medium", "high"]).optional(),
  onboarding_visto: z.boolean().optional(),
});

const defaults = { calidad_imagen: "low", onboarding_visto: false } as const;

export function effectiveSettings(saved: JsonObject) {
  return { ...defaults, ...settingsInput.parse(saved) };
}
