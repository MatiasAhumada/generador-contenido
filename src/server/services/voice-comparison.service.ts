import { createHash } from "node:crypto";
import { mkdir, open, stat, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { ApiError } from "@/server/errors/api-error";
import { providerMode } from "@/server/config/worker";
import { encodeWav } from "@/server/pipeline/audio";
import { durationFor, SAMPLE_RATE } from "@/server/providers/cartesia";
import { speechModel, synthesizeOpenRouterSpeech, openRouterSpeechVoices } from "@/server/providers/openrouter-speech";
import { providerKey } from "@/server/services/provider.service";
import { streamFile } from "@/server/storage/media";

export const COMPARISON_TEXT = "¿Viste eso? Parecía un error más. Pero había una pista frente a nosotros. La seguimos y, de pronto, todo encajó.";
const rate = { "elevenlabs/eleven-v4-turbo": .00004, "elevenlabs/eleven-v4": .00008 } as const;
const inFlight = new Map<string, Promise<{ url: string; duracion: number; estimado_usd: number; simulado: boolean }>>();
function location(studio: string, model: keyof typeof rate) {
  const scope = createHash("sha256").update(studio).digest("hex").slice(0, 24);
  const id = model === "elevenlabs/eleven-v4-turbo" ? "turbo" : "v4";
  const root = resolve(process.env.STUDIO_VOICE_COMPARISON_ROOT || ".local/voice-comparisons", scope);
  return { root, id, audio: join(root, `${id}.wav`), marker: join(root, `${id}.attempted`) };
}
export async function prepareVoiceComparison(studio: string, rawModel: string) {
  const model = speechModel.parse(rawModel);
  const file = location(studio, model);
  const url = `/api/voces/comparar?modelo=${encodeURIComponent(model)}`;
  const estimate = Number((COMPARISON_TEXT.length * rate[model]).toFixed(6));
  if (COMPARISON_TEXT.length > 150 || COMPARISON_TEXT.length * (rate[model] + rate[model === "elevenlabs/eleven-v4" ? "elevenlabs/eleven-v4-turbo" : "elevenlabs/eleven-v4"]) > .02)
    throw new ApiError(409, "VOICE_COMPARISON_BUDGET", "La muestra excede el límite autorizado de USD 0,02.");
  const saved = await stat(file.audio).catch(() => null);
  if (saved) return { url, duracion: Math.max(0, (saved.size - 44) / (SAMPLE_RATE * 2)), estimado_usd: estimate, simulado: providerMode() === "fixture" };
  if (inFlight.has(file.audio)) return inFlight.get(file.audio)!;
  const task = (async () => {
    await mkdir(file.root, { recursive: true, mode: 0o700 });
    const simulated = providerMode() === "fixture";
    if (!simulated) {
      if (!await providerKey(studio, "openrouter")) throw new ApiError(409, "OPENROUTER_CONFIG", "Conectá OpenRouter antes de pedir una muestra de voz.");
      if (!(await openRouterSpeechVoices(model)).includes("sarah")) throw new ApiError(409, "OPENROUTER_VOICE_UNAVAILABLE", "La voz de la muestra no figura en el catálogo actual.");
    }
    try { await writeFile(file.marker, new Date().toISOString(), { flag: "wx" }); }
    catch { throw new ApiError(409, "VOICE_COMPARISON_ATTEMPTED", "Esta muestra ya se intentó. Revisá el resultado antes de solicitar otro cargo."); }
    const reply = simulated ? { pcm: Buffer.alloc(SAMPLE_RATE * 2 * 8) } : await synthesizeOpenRouterSpeech(studio, { text: COMPARISON_TEXT, model, voice: "sarah" }, AbortSignal.timeout(120_000));
    await writeFile(file.audio, encodeWav(reply.pcm), { flag: "wx" });
    return { url, duracion: durationFor(reply.pcm), estimado_usd: estimate, simulado: simulated };
  })().finally(() => inFlight.delete(file.audio));
  inFlight.set(file.audio, task);
  return task;
}
export async function voiceComparisonResponse(request: Request, studio: string, rawModel: string) {
  const model = speechModel.parse(rawModel);
  const file = await open(location(studio, model).audio, "r").catch(() => null);
  if (!file) throw new ApiError(404, "VOICE_COMPARISON_MISSING", "Todavía no existe esa muestra de voz.");
  const metadata = await file.stat();
  return streamFile(request, file, "audio/wav", { etag: `"${model}-${metadata.size}"`, modified: metadata.mtime });
}
