import { z } from "zod";

export type JsonValue = string | number | boolean | null | JsonValue[] | JsonObject;
export interface JsonObject {
  [key: string]: JsonValue;
}

export const jsonObjectSchema = z.record(z.string(), z.json());

export function asJsonObject(value: unknown): JsonObject {
  return jsonObjectSchema.parse(value);
}
