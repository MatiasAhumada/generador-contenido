import { createHash } from "node:crypto";
import { z } from "zod";
import type { JsonObject, JsonValue } from "./json";

class LegacyNumber {
  constructor(readonly source: string) {}
}

export type SignedValue = JsonValue | LegacyNumber | SignedValue[] | SignedObject;
export interface SignedObject {
  [key: string]: SignedValue;
}

const signedValue: z.ZodType<SignedValue> = z.lazy(() =>
  z.union([z.string(), z.number(), z.boolean(), z.null(), z.instanceof(LegacyNumber), z.array(signedValue), z.record(z.string(), signedValue)]),
);
const signedObject = z.record(z.string(), signedValue);
const numberValue = z.number();
const objectValue = z.record(z.string(), z.unknown());
const floatPattern = /[.eE]/;
const integralFloatPattern = /^-?\d+$/;

export function readSignedJson(source: string): SignedObject {
  return signedObject.parse(JSON.parse(source, (_key, value: unknown, context?: { source?: string }) => {
    if (context?.source && numberValue.safeParse(value).success && floatPattern.test(context.source)) {
      return new LegacyNumber(context.source);
    }
    if (numberValue.safeParse(value).success && !Number.isSafeInteger(value)) {
      throw new Error("El documento contiene un entero fuera del rango exacto de JavaScript.");
    }
    return value;
  }));
}

function pythonFloat(source: string): string {
  const number = Number(source);
  if (!Number.isFinite(number)) throw new Error("El documento contiene un número no finito.");
  if (Object.is(number, -0)) return "-0.0";
  if (!number) return "0.0";
  const magnitude = Math.abs(number);
  if (magnitude < 1e-4 || magnitude >= 1e16) {
    const [mantissa, exponent] = number.toExponential().split("e");
    let sign = "+";
    if (exponent.startsWith("-")) sign = "-";
    return `${mantissa}e${sign}${exponent.replace(/^[+-]/, "").padStart(2, "0")}`;
  }
  const shortest = number.toString();
  if (integralFloatPattern.test(shortest)) return `${shortest}.0`;
  return shortest;
}

export function pythonKeyCompare(left: string, right: string): number {
  const leftPoints = Array.from(left, (character) => character.codePointAt(0) ?? 0);
  const rightPoints = Array.from(right, (character) => character.codePointAt(0) ?? 0);
  for (let index = 0; index < Math.min(leftPoints.length, rightPoints.length); index++) {
    if (leftPoints[index] !== rightPoints[index]) return leftPoints[index] - rightPoints[index];
  }
  return leftPoints.length - rightPoints.length;
}

export function canonicalJson(value: SignedValue): string {
  if (value instanceof LegacyNumber) return pythonFloat(value.source);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(", ")}]`;
  const objectResult = objectValue.safeParse(value);
  if (objectResult.success) {
    const object = objectResult.data as SignedObject;
    return `{${Object.keys(object).sort(pythonKeyCompare).map((key) =>
      `${JSON.stringify(key)}: ${canonicalJson(object[key])}`).join(", ")}}`;
  }
  const number = numberValue.safeParse(value);
  if (number.success && !Number.isInteger(number.data)) return pythonFloat(String(number.data));
  return JSON.stringify(value);
}

export function signatureFor(value: SignedValue): string {
  return createHash("sha256").update(canonicalJson(value)).digest("hex").slice(0, 16);
}

export function snapshot(value: SignedObject): { json: JsonObject; exact: string | null } {
  const canonical = canonicalJson(value);
  const json = z.record(z.string(), z.json()).parse(JSON.parse(canonical));
  if (canonical === canonicalJson(json)) return { json, exact: null };
  return { json, exact: canonical };
}

export function restoreSnapshot(json: JsonObject, exact?: string | null): SignedObject {
  if (exact) return readSignedJson(exact);
  return json;
}
