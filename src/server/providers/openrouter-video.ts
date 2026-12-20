import { STUDIO_NAME } from "@/constants/brand.constant";
import axios from "axios";
import { z } from "zod";
import { providerKey } from "@/server/services/provider.service";
import { StageFailure } from "@/server/errors/job-errors";
import { decimalUsd, usdInput, usdMicros } from "@/server/domain/money";

export const clipResolution = z.enum(["480p", "720p"]);
export type ClipResolution = z.output<typeof clipResolution>;
export const HYBRID_VIDEO_MODEL = "x-ai/grok-imagine-video-1.5-lite";
const origin = "https://openrouter.ai";
const maximum = 40 * 1024 * 1024;
const modelCatalog = z.object({ data: z.array(z.object({ id: z.string(), canonical_slug: z.string(),
  supported_durations: z.array(z.number()), supported_resolutions: z.array(z.string()), supported_aspect_ratios: z.array(z.string()),
  supported_frame_images: z.array(z.string()).nullable(), pricing_skus: z.record(z.string(), z.string()).default({}),
})) });
const endpoints = z.object({ data: z.object({ id: z.string(), architecture: z.object({ output_modalities: z.array(z.string()) }),
  endpoints: z.array(z.object({ tag: z.string().regex(/^[a-z0-9-]+$/) })) }) });
export const videoQuote = z.object({ model: z.literal(HYBRID_VIDEO_MODEL), provider: z.string(), canonical: z.string(),
  seconds: z.literal(5), resolution: clipResolution, aspect: z.literal("9:16"), outputUsd: usdInput.nullable(), inputUsd: usdInput.nullable(), totalUsd: usdInput.nullable(),
  checkedAt: z.string(), simulated: z.boolean() });
export type VideoQuote = z.output<typeof videoQuote>;
export const videoStatus = z.object({ id: z.string().regex(/^[A-Za-z0-9_-]{1,200}$/), polling_url: z.string(),
  status: z.enum(["pending", "in_progress", "completed", "failed", "cancelled", "expired"]),
  unsigned_urls: z.array(z.string()).optional(), usage: z.object({ cost: usdInput.nullish() }).nullish() });
export type VideoStatus = z.output<typeof videoStatus>;

export function videoApiUrl(value: string): string {
  const url = new URL(value);
  if (url.origin !== origin || url.username || url.password || !/^\/api\/v1\/videos\/[A-Za-z0-9_-]+(?:\/content)?$/.test(url.pathname)) throw new StageFailure("OPENROUTER_VIDEO_URL", "El proveedor devolvió una ruta de video no válida.");
  return url.href;
}

export function quoteVideo(catalog: unknown, providers: unknown, resolution:ClipResolution="720p"): VideoQuote | null {
  const rows = z.object({ data: z.array(z.object({ id: z.string() }).loose()) }).safeParse(catalog);
  const models = modelCatalog.safeParse({ data: rows.data?.data.filter((entry) => entry.id === HYBRID_VIDEO_MODEL) }); const serving = endpoints.safeParse(providers);
  if (!models.success || !serving.success || serving.data.data.id !== HYBRID_VIDEO_MODEL || !serving.data.data.architecture.output_modalities.includes("video")) return null;
  const model = models.data.data.find((entry) => entry.id === HYBRID_VIDEO_MODEL);
  const provider = serving.data.data.endpoints;
  if (!model || provider.length !== 1 || !model.supported_durations.includes(5) || !model.supported_resolutions.includes(resolution) || !model.supported_aspect_ratios.includes("9:16") || !model.supported_frame_images?.includes("first_frame")) return null;
  const output = usdInput.safeParse(model.pricing_skus[`cents_per_video_output_second_${resolution}`]);
  const image = usdInput.safeParse(model.pricing_skus.cents_per_image_input);
  const outputUsd = output.success ? (usdMicros(output.data) * 5n + 99n) / 100n : null; const inputUsd = image.success ? (usdMicros(image.data) + 99n) / 100n : null;
  return videoQuote.parse({ model: HYBRID_VIDEO_MODEL, canonical: model.canonical_slug, provider: provider[0].tag, seconds: 5, resolution, aspect: "9:16",
    outputUsd: outputUsd === null ? null : decimalUsd(outputUsd), inputUsd: inputUsd === null ? null : decimalUsd(inputUsd), totalUsd: outputUsd === null || inputUsd === null ? null : decimalUsd(outputUsd + inputUsd), checkedAt: new Date().toISOString(), simulated: false });
}

export function videoCapabilities(catalog: unknown, providers: unknown, resolution:ClipResolution="720p") {
  const quote = quoteVideo(catalog, providers, resolution); if (quote) return { quote, model: HYBRID_VIDEO_MODEL, missing: [] as string[], reason: "Capacidades confirmadas." };
  const rows = z.object({ data: z.array(z.object({ id: z.string() }).loose()) }).safeParse(catalog);
  const raw = rows.data?.data.find(row => row.id === HYBRID_VIDEO_MODEL); const model = modelCatalog.safeParse({ data: raw ? [raw] : [] });
  const serving = endpoints.safeParse(providers); const missing: string[] = [];
  if (!raw) missing.push("modelo ausente del catálogo de video");
  else if (!model.success) {
    const fields = new Set(model.error.issues.map(issue => String(issue.path.at(-1))));
    const labels: Record<string, string> = { supported_durations: "duración de 5 s", supported_resolutions: `resolución ${resolution}`, supported_aspect_ratios: "aspecto 9:16", supported_frame_images: "entrada de primer fotograma", canonical_slug: "versión canónica del modelo" };
    for (const field of fields) missing.push(labels[field] ?? `metadata del campo ${field}`);
  }
  else { const item = model.data.data[0]; if (!item.supported_durations.includes(5)) missing.push("duración de 5 s"); if (!item.supported_resolutions.includes(resolution)) missing.push(`resolución ${resolution}`); if (!item.supported_aspect_ratios.includes("9:16")) missing.push("aspecto 9:16"); if (!item.supported_frame_images?.includes("first_frame")) missing.push("entrada de primer fotograma"); }
  if (!serving.success || serving.data.data.id !== HYBRID_VIDEO_MODEL) missing.push("endpoint correspondiente al modelo");
  else { if (!serving.data.data.architecture.output_modalities.includes("video")) missing.push("salida de video"); if (serving.data.data.endpoints.length !== 1) missing.push("proveedor único confirmado"); }
  return { quote: null, model: HYBRID_VIDEO_MODEL, missing, reason: `${HYBRID_VIDEO_MODEL}: falta confirmar ${missing.join(", ") || "las capacidades del endpoint"}. Los fotogramas quedan guardados; no se pidió un clip.` };
}
export async function currentVideoCapabilities(studio: string, signal: AbortSignal, resolution:ClipResolution="720p") {
  try {
    const auth = await headers(studio); const options = { headers: auth, signal, timeout: 12_000, maxRedirects: 0, maxContentLength: 2_000_000 };
    const [catalog, providers] = await Promise.all([axios.get<unknown>(`${origin}/api/v1/videos/models`, options), axios.get<unknown>(`${origin}/api/v1/models/${HYBRID_VIDEO_MODEL}/endpoints`, options)]);
    return videoCapabilities(catalog.data, providers.data, resolution);
  } catch { signal.throwIfAborted(); return { quote: null, model: HYBRID_VIDEO_MODEL, missing: ["consulta al catálogo"], reason: `${HYBRID_VIDEO_MODEL}: no se pudo consultar el catálogo de capacidades. Los fotogramas quedan guardados.` }; }
}

async function headers(studio: string) {
  const key = await providerKey(studio, "openrouter");
  if (!key) throw new StageFailure("OPENROUTER_CONFIG", "Falta la conexión de OpenRouter.");
  return { Authorization: `Bearer ${key}`, "X-Title": STUDIO_NAME };
}

export async function currentVideoQuote(studio: string, signal: AbortSignal, resolution:ClipResolution="720p"): Promise<VideoQuote | null> {
  return (await currentVideoCapabilities(studio, signal, resolution)).quote;
}

export async function submitVideo(studio: string, quote: VideoQuote, prompt: string, firstFrame: Buffer, operation: string, signal: AbortSignal): Promise<VideoStatus> {
  if (Date.now() - Date.parse(quote.checkedAt) > 60_000 || quote.simulated || firstFrame.length > 3 * 1024 * 1024) throw new StageFailure("OPENROUTER_VIDEO_QUOTE", "La cotización del clip no está vigente.");
  const response = await axios.post<unknown>(`${origin}/api/v1/videos`, { model: quote.model, prompt, duration: 5, resolution: quote.resolution, aspect_ratio: "9:16", generate_audio: false,
    provider: { only: [quote.provider] }, frame_images: [{ type: "image_url", image_url: { url: `data:image/png;base64,${firstFrame.toString("base64")}` }, frame_type: "first_frame" }] },
  { headers: { ...await headers(studio), "Idempotency-Key": operation }, signal, timeout: 45_000, maxRedirects: 0, maxContentLength: 200_000, maxBodyLength: 5_000_000 });
  const result = videoStatus.parse(response.data); videoApiUrl(result.polling_url); return result;
}

export async function pollVideo(studio: string, url: string, signal: AbortSignal): Promise<VideoStatus> {
  const response = await axios.get<unknown>(videoApiUrl(url), { headers: await headers(studio), signal, timeout: 20_000, maxRedirects: 0, maxContentLength: 200_000 });
  const result = videoStatus.parse(response.data); videoApiUrl(result.polling_url); return result;
}

export async function downloadVideo(studio: string, url: string, signal: AbortSignal): Promise<Buffer> {
  const response = await axios.get<ArrayBuffer>(videoApiUrl(url), { headers: await headers(studio), signal, timeout: 60_000, maxRedirects: 0, responseType: "arraybuffer", maxContentLength: maximum });
  return Buffer.from(response.data);
}
