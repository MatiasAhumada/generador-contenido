import { z } from "zod";
import { effortSchema, modelSchema } from "@/server/domain/job";

export const generationChoiceSchema = z.object({ modelo: modelSchema, esfuerzo: effortSchema });
export const codexModelSchema = z.object({
  model: modelSchema, displayName: z.string(), description: z.string().default(""),
  defaultReasoningEffort: effortSchema, isDefault: z.boolean(),
  supportedReasoningEfforts: z.array(z.object({ reasoningEffort: effortSchema, description: z.string() })).min(1),
});
export const codexStateSchema = z.object({
  conectado: z.boolean(), modelos: z.array(codexModelSchema), plan: z.string().nullable(),
  login: z.object({ url: z.url({ protocol: /^https$/ }).nullable(), codigo: z.string(), vence: z.string() }).nullable(),
  error: z.string().nullable(),
});
export const connectionSetupSchema = z.object({
  simulado: z.boolean(), listo: z.boolean(), codex: codexStateSchema,
  cartesia: z.boolean(), openrouter: z.boolean(), almacen: z.boolean(),
  pendientes: z.array(z.object({ id: z.string(), nombre: z.string() })),
});
export const connectionActionSchema = z.discriminatedUnion("accion", [
  z.object({ accion: z.enum(["conectar", "cancelar", "desconectar", "completar_simulacion", "comprobar"]) }).strict(),
  z.object({ accion: z.literal("clave"), proveedor: z.enum(["cartesia", "openrouter"]), clave: z.string().trim().min(1).max(1000).regex(/^[!-~]+$/) }).strict(),
]);
