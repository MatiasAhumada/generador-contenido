import axios from "axios";
import { z } from "zod";
import { decimalUsd, usdInput, usdMicros } from "@/server/domain/money";
import { catalogLimits, headers, mediaBase, mediaResponse } from "./openrouter-client";
import { ProviderRejected } from "@/server/errors/job-errors";
const endpoint = z.object({ provider_tag: z.string().regex(/^[a-z0-9-]+$/), supported_parameters: z.object({
  output_format: z.object({ values: z.array(z.string()) }).optional(),
  input_references: z.object({ max: z.number().int().min(0), min: z.number().int().min(0) }),
  resolution: z.object({ values: z.array(z.string()) }), aspect_ratio: z.object({ values: z.array(z.string()) }),
}), pricing: z.array(z.unknown()).optional() });
function imageEndpoints(raw: unknown, model: string): unknown[] | undefined {
  const modality = z.union([z.string(), z.object({ type: z.string() }).transform(entry => entry.type)]);
  const catalog = z.object({
    id: z.literal(model), endpoints: z.array(z.unknown()), output_modalities: z.array(modality).optional(),
  }).safeParse(raw);
  if (!catalog.success) return;
  const modes = catalog.data.output_modalities;
  if (modes && !modes.includes("image")) return;
  return catalog.data.endpoints;
}

function imagePrice(raw: unknown, references: number) {
    const pricing = z.array(z.object({ billable: z.enum(["input_image", "output_image"]), unit: z.literal("image"), cost_usd: usdInput }).strict()).nonempty().safeParse(raw);
    const complete = pricing.success && pricing.data.some(price => price.billable === "output_image") && (!references || pricing.data.some(price => price.billable === "input_image"));
    const total = complete ? pricing.data.reduce((sum, price) => sum + usdMicros(price.cost_usd) * BigInt(price.billable === "input_image" ? references : 1), 0n) : null;
    return total;
}

export interface ReferenceImageQuoteResult { quote?: { provider: string; totalUsd: string | null; model: string; resolution: "1K"; aspect: "9:16" }; motivo?: string }
export function quoteReferenceImage(data: unknown, model: string, references = 1): ReferenceImageQuoteResult {
  if (!Number.isInteger(references) || references < 0 || references > 6) return { motivo: "Cantidad de referencias fuera del límite del elenco." };
  const response = imageEndpoints(data, model);
  if (!response) return { motivo: "El catálogo de imágenes no confirmó el modelo configurado." };
  const reasons = new Set<string>();
  const choices = response.flatMap((raw) => {
    const parsed = endpoint.safeParse(raw); if (!parsed.success) { reasons.add("faltan datos validados de endpoint: " + [...new Set(parsed.error.issues.map(issue => issue.path.join(".")))].join(", ")); return []; }
    const row = parsed.data;
    if (references < row.supported_parameters.input_references.min || references > row.supported_parameters.input_references.max) { reasons.add(`el plano requiere ${references} referencias y el endpoint admite ${row.supported_parameters.input_references.min}–${row.supported_parameters.input_references.max}`); return []; }
    if (!row.supported_parameters.aspect_ratio.values.includes("9:16") || !row.supported_parameters.resolution.values.includes("1K")) { reasons.add("no se acreditó 9:16 y 1K"); return []; }
    const total = imagePrice(row.pricing, references);
    return [{ provider: row.provider_tag, totalUsd: total === null ? null : decimalUsd(total), model, resolution: "1K" as const, aspect: "9:16" as const }];
  });
  if (choices.length !== 1) return { motivo: `No se enviaron referencias: ${choices.length > 1 ? "hay varios endpoints y ninguno está fijado de forma inequívoca" : [...reasons].join("; ") || "el catálogo no contiene endpoints verificables"}.` };
  return { quote: choices[0] };
}
export async function referenceImageQuote(studio: string, model: string, signal: AbortSignal, references = 1): Promise<ReferenceImageQuoteResult> {
  if (!/^[a-z0-9-]+\/[a-z0-9.-]+$/.test(model)) return { motivo: "El modelo de imágenes no es válido." };
  try {
    return quoteReferenceImage(await imageCatalog(studio, model, signal), model, references);
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof ProviderRejected) return { motivo: error.message };
    return { motivo: "Revisá la conexión de OpenRouter. No se envió la foto." };
  }
}

export async function imageCatalog(studio: string, model: string, signal: AbortSignal, authorize = headers) {
  const url = mediaBase + "/images/models/" + model + "/endpoints";
  const response = await mediaResponse(axios.get<unknown>(url, { ...catalogLimits, headers: await authorize(studio), signal }), signal, true);
  return response.data;
}

export function imageOffer(raw: unknown, model: string, aspect: string, resolution: string, format: string | null, count: number, provider?: string) {
  const catalog = imageEndpoints(raw, model);
  if (!catalog) throw new ProviderRejected("OPENROUTER_IMAGE_MODEL", "Elegí un modelo con salida de imagen en OpenRouter.");
  const matches = catalog.flatMap(row => {
    const parsed = endpoint.safeParse(row);
    if (!parsed.success || (provider && parsed.data.provider_tag !== provider)) return [];
    const params = parsed.data.supported_parameters;
    if (count < params.input_references.min || count > params.input_references.max ||
        !params.aspect_ratio.values.includes(aspect) || !params.resolution.values.includes(resolution) ||
        (format && !params.output_format?.values.includes(format))) return [];
    const price = imagePrice(parsed.data.pricing, count);
    return [{ provider: parsed.data.provider_tag, totalUsd: price == null ? null : decimalUsd(price) }];
  });
  if (matches.length !== 1) throw new ProviderRejected("OPENROUTER_IMAGE_CAPABILITY", "Elegí un único proveedor compatible con la resolución, el formato y la cantidad de referencias.");
  return matches[0];
}

export function imageProvider(raw: unknown, model: string, aspect: string, resolution: string, format: string | null, count: number, provider?: string, expectedUsd?: string | null) {
  const offer = imageOffer(raw, model, aspect, resolution, format, count, provider);
  if (expectedUsd !== undefined && (expectedUsd == null || offer.totalUsd !== decimalUsd(usdMicros(expectedUsd))))
    throw new ProviderRejected("QUOTE_CHANGED", "La tarifa por imagen cambió o no está disponible. Volvé a cotizar.");
  return offer.provider;
}
