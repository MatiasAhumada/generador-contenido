import { z } from "zod";
import { decimalUsd, usdInput, usdMicros } from "./money";
import { StageFailure } from "@/server/errors/job-errors";

export function spendingPolicy() {
  return {
    daily: usdInput.parse(process.env.STUDIO_DAILY_LIMIT_USD ?? "1.50"),
    feeBps: z.coerce.number().int().min(0).max(10000).parse(process.env.STUDIO_OPENROUTER_FEE_BPS ?? 0),
  };
}

export function withFee(base: string, bps: number) {
  const value = usdMicros(usdInput.parse(base));
  return decimalUsd(value + (value * BigInt(bps) + 9999n) / 10000n);
}

export function requirePrice(price: string | null | undefined) {
  const parsed = usdInput.safeParse(price);
  if (!parsed.success) throw new StageFailure("PRICE_UNKNOWN", "Falta una tarifa verificable para la unidad solicitada.");
  return parsed.data;
}

export function localOperatingEstimate(mode: "local" | "premium") {
  if (mode !== "local") return null;
  const estimate = usdInput.optional().parse(process.env.STUDIO_LOCAL_OPERATING_USD);
  if (!estimate) return null;
  return decimalUsd(usdMicros(estimate));
}
