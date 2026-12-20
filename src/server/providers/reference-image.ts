import axios from "axios";
import { z } from "zod";
import { decimalUsd, usdInput, usdMicros } from "@/server/domain/money";
import { providerKey } from "@/server/services/provider.service";
const endpoint = z.object({ provider_tag: z.string().regex(/^[a-z0-9-]+$/), supported_parameters: z.object({
  input_references: z.object({ max: z.number().int().min(0), min: z.number().int().min(0) }),
  resolution: z.object({ values: z.array(z.string()) }), aspect_ratio: z.object({ values: z.array(z.string()) }),
}), pricing: z.array(z.unknown()).optional() });
export interface ReferenceImageQuoteResult { quote?: { provider: string; totalUsd: string | null; model: string; resolution: "1K"; aspect: "9:16" }; motivo?: string }
export function quoteReferenceImage(data: unknown, model: string, references = 1): ReferenceImageQuoteResult {
  if (!Number.isInteger(references) || references < 0 || references > 6) return { motivo: "Cantidad de referencias fuera del límite del elenco." };
  const response = z.object({ id: z.literal(model), endpoints: z.array(z.unknown()) }).safeParse(data);
  if (!response.success) return { motivo: "El catálogo de imágenes no confirmó el modelo configurado." };
  const reasons = new Set<string>();
  const choices = response.data.endpoints.flatMap((raw) => {
    const parsed = endpoint.safeParse(raw); if (!parsed.success) { reasons.add("faltan datos validados de endpoint: " + [...new Set(parsed.error.issues.map(issue => issue.path.join(".")))].join(", ")); return []; }
    const row = parsed.data;
    if (references < row.supported_parameters.input_references.min || references > row.supported_parameters.input_references.max) { reasons.add(`el plano requiere ${references} referencias y el endpoint admite ${row.supported_parameters.input_references.min}–${row.supported_parameters.input_references.max}`); return []; }
    if (!row.supported_parameters.aspect_ratio.values.includes("9:16") || !row.supported_parameters.resolution.values.includes("1K")) { reasons.add("no se acreditó 9:16 y 1K"); return []; }
    const pricing = z.array(z.object({ billable: z.enum(["input_image", "output_image"]), unit: z.literal("image"), cost_usd: usdInput }).strict()).nonempty().safeParse(row.pricing);
    const complete = pricing.success && pricing.data.some(price => price.billable === "output_image") && (!references || pricing.data.some(price => price.billable === "input_image"));
    const total = complete ? pricing.data.reduce((sum, price) => sum + usdMicros(price.cost_usd) * BigInt(price.billable === "input_image" ? references : 1), 0n) : null;
    return [{ provider: row.provider_tag, totalUsd: total === null ? null : decimalUsd(total), model, resolution: "1K" as const, aspect: "9:16" as const }];
  });
  if (choices.length !== 1) return { motivo: `No se enviaron referencias: ${choices.length > 1 ? "hay varios endpoints y ninguno está fijado de forma inequívoca" : [...reasons].join("; ") || "el catálogo no contiene endpoints verificables"}.` };
  return { quote: choices[0] };
}
export async function referenceImageQuote(studio: string, model: string, signal: AbortSignal, references = 1): Promise<ReferenceImageQuoteResult> {
  if (!/^[a-z0-9-]+\/[a-z0-9.-]+$/.test(model)) return { motivo: "El modelo de imágenes no es válido." };
  try {
    const key = await providerKey(studio, "openrouter");
    if (!key) return { motivo: "Falta conectar OpenRouter." };
    const result = await axios.get<unknown>(`https://openrouter.ai/api/v1/images/models/${model}/endpoints`, { headers: { Authorization: `Bearer ${key}` }, signal, timeout: 12_000, maxRedirects: 0, maxContentLength: 1_000_000 });
    return quoteReferenceImage(result.data, model, references);
  } catch { signal.throwIfAborted(); return { motivo: "No se pudo consultar el catálogo privado de imágenes. No se envió la foto." }; }
}
