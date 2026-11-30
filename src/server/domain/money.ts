import { z } from "zod";

const SCALE = 100_000_000n;
const DECIMAL = /^(?:0|[1-9]\d{0,8})(?:\.\d{1,8})?$/;

export const usdInput = z.union([z.string().regex(DECIMAL), z.number().finite().nonnegative().max(999_999_999)])
  .transform((amount) => z.coerce.string().parse(amount))
  .transform((value) => {
    if (DECIMAL.test(value)) return value;
    return Number(value).toFixed(8);
  });

export function usdMicros(value: string): bigint {
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * SCALE + BigInt(fraction.padEnd(8, "0").slice(0, 8));
}

export function decimalUsd(value: bigint): string {
  return `${value / SCALE}.${(value % SCALE).toString().padStart(8, "0")}`;
}

export function voiceCost(rate: string, characters: number): string {
  return decimalUsd(usdMicros(rate) * BigInt(characters));
}
