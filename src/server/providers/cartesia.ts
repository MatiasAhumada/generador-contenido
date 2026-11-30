import { setTimeout as wait } from "node:timers/promises";
import type { Readable } from "node:stream";
import axios from "axios";
import { z } from "zod";
import { workerConfig } from "@/server/config/worker";
import { providerKey } from "@/server/services/provider.service";
import { ProviderRejected, StageFailure } from "@/server/errors/job-errors";
import { speedFactor, words, type VoiceOptions } from "@/server/pipeline/text";

const URL = "https://api.cartesia.ai";
const LEGACY_VERSION = "2025-04-16";
const CURRENT_VERSION = "2026-08-14";
const HTTP_TIMEOUT_MS = 180_000;
const LEGACY_EMOTIONS: Record<string, string> = {
  anger: "angry", curiosity: "curious", positivity: "happy", sadness: "sad", surprise: "surprised",
};
const MAX_AUDIO_BYTES = 44_100 * 2 * 900;
export const SAMPLE_RATE = 44_100;
const MAX_VOICE_PAGES = 12;
const AUDIO_FRAME_BYTES = 2;

export const wordMark = z.object({ w: z.string(), s: z.number().nonnegative(), e: z.number().nonnegative() })
  .refine((mark) => mark.e >= mark.s);
export type WordMark = { w: string; s: number; e: number };
export interface Synthesis { pcm: Buffer; marks: WordMark[]; estimated: boolean; }
const eventShape = z.object({
  type: z.string().optional(), done: z.boolean().optional(), data: z.string().optional(),
  error: z.unknown().optional(), word_timestamps: z.object({
    words: z.array(z.string()), start: z.array(z.number()), end: z.array(z.number()),
  }).optional(),
}).loose();

async function cartesiaKey(studioId: string): Promise<string> {
  const key = await providerKey(studioId, "cartesia");
  if (!key) throw new ProviderRejected("CARTESIA_KEY_REQUIRED", "El estudio necesita una clave de Cartesia.");
  return key;
}

function voiceName(language: string): string {
  if (language === "en") return "a892d232-f705-40d7-bc8d-e368b295ec2a";
  return "b042270c-d46f-4d4f-8fb0-7dd7c5fe5615";
}

export function effectiveVoiceId(options: VoiceOptions): string {
  return options.voz_id ?? voiceName(options.idioma);
}

export async function assertCartesiaConfigured(studioId: string): Promise<void> {
  await cartesiaKey(studioId);
}

function estimatedMarks(text: string, duration: number): WordMark[] {
  const tokens = words(text);
  const each = duration / Math.max(tokens.length, 1);
  return tokens.map((word, index) => ({ w: word, s: index * each, e: (index + 1) * each }));
}

export async function fixtureVoice(text: string, options: VoiceOptions, signal: AbortSignal): Promise<Synthesis> {
  await wait(workerConfig().fixtureDelayMs, undefined, { signal });
  const duration = Math.max(0.1, words(text).length / (2.5 * speedFactor(options.velocidad)));
  const frames = Math.floor(duration * SAMPLE_RATE);
  return { pcm: Buffer.alloc(frames * AUDIO_FRAME_BYTES), marks: estimatedMarks(text, frames / SAMPLE_RATE), estimated: false };
}

export async function parseVoiceStream(stream: Readable, text: string): Promise<Synthesis> {
  const audio: Buffer[] = [];
  const marks: WordMark[] = [];
  let done = false;
  let total = 0;
  let buffered = "";
  stream.setEncoding("utf8");
  function parse(line: string): void {
    if (!line.startsWith("data:")) return;
    const value = line.slice(5).trim();
    if (value === "[DONE]") {
      done = true;
      return;
    }
    const event = eventShape.parse(JSON.parse(value));
    if (event.type === "error" || event.error) throw new StageFailure("CARTESIA_STREAM", "Cartesia interrumpió la síntesis.");
    if (event.done || event.type === "done") done = true;
    if (event.data) {
      const chunk = Buffer.from(event.data, "base64");
      total += chunk.length;
      if (total > MAX_AUDIO_BYTES) throw new StageFailure("CARTESIA_STREAM", "La síntesis supera el límite de audio.");
      audio.push(chunk);
    }
    const timestamps = event.word_timestamps;
    if (timestamps) {
      for (const [index, word] of timestamps.words.entries()) {
        const checked = wordMark.safeParse({ w: word, s: timestamps.start[index], e: timestamps.end[index] });
        if (checked.success) marks.push(checked.data);
      }
    }
  }
  try {
    for await (const chunk of stream) {
      buffered += String(chunk);
      const lines = buffered.split(/\r?\n/);
      buffered = lines.pop() ?? "";
      if (buffered.length > MAX_AUDIO_BYTES) throw new StageFailure("CARTESIA_STREAM", "Respuesta de voz fuera del límite.");
      for (const line of lines) parse(line);
    }
    if (buffered) parse(buffered);
  } finally {
    stream.destroy();
  }
  if (!done || !total || total % AUDIO_FRAME_BYTES) throw new StageFailure("CARTESIA_STREAM", "La síntesis terminó sin audio completo.");
  const pcm = Buffer.concat(audio, total);
  if (!marks.length) return { pcm, marks: estimatedMarks(text, durationFor(pcm)), estimated: true };
  return { pcm, marks, estimated: false };
}

export async function synthesizeVoice(studioId: string, text: string, options: VoiceOptions, signal: AbortSignal): Promise<Synthesis> {
  const key = await cartesiaKey(studioId);
  const configured = process.env.STUDIO_CARTESIA_VERSION ?? CURRENT_VERSION;
  if (![CURRENT_VERSION, LEGACY_VERSION].includes(configured)) throw new ProviderRejected("CARTESIA_CONFIG", "La versión configurada para Cartesia no es válida.");
  const voice = effectiveVoiceId(options);
  const emotion = options.emociones[0]?.split(":")[0];
  const generation = { speed: speedFactor(options.velocidad), emotion: LEGACY_EMOTIONS[emotion] ?? emotion };
  let selection: string | { mode: string; id: string } = voice;
  const headers: Record<string, string> = { Authorization: `Bearer ${key}`, "Cartesia-Version": configured };
  if (configured === LEGACY_VERSION) {
    selection = { mode: "id", id: voice };
    delete headers.Authorization;
    headers["X-API-Key"] = key;
  }
  const response = await axios.post<Readable>(`${URL}/tts/sse`, {
    model_id: options.modelo, transcript: text, voice: selection,
    output_format: { container: "raw", encoding: "pcm_s16le", sample_rate: SAMPLE_RATE },
    language: options.idioma.split("-")[0], add_timestamps: true, generation_config: generation,
  }, {
    headers,
    responseType: "stream", timeout: HTTP_TIMEOUT_MS, signal: AbortSignal.any([signal, AbortSignal.timeout(HTTP_TIMEOUT_MS)]),
    maxRedirects: 0, validateStatus: () => true,
  });
  if (response.status !== 200) {
    response.data.destroy();
    if ([400, 401, 402, 403, 404, 422, 429].includes(response.status)) {
      throw new ProviderRejected("CARTESIA_REJECTED", "Cartesia rechazó la solicitud de voz.");
    }
    throw new StageFailure("CARTESIA_UNAVAILABLE", "No se pudo confirmar el resultado de Cartesia.");
  }
  return parseVoiceStream(response.data, text);
}

export function durationFor(pcm: Buffer): number {
  return pcm.length / (SAMPLE_RATE * AUDIO_FRAME_BYTES);
}

const catalogVoice = z.object({
  id: z.string(), name: z.string(), language: z.string().nullish(), description: z.string().nullish(),
  gender: z.string().nullish(), accents: z.array(z.object({ locale: z.string(), is_native: z.boolean().optional() })).optional(),
});
const catalogResponse = z.object({ data: z.array(catalogVoice), has_more: z.boolean(), next_page: z.string().nullish() });

export async function voiceCatalog(studioId: string, language?: string, nativeOnly = false, signal?: AbortSignal) {
  const key = await cartesiaKey(studioId);
  const results = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_VOICE_PAGES; page++) {
    const response = await axios.get<unknown>(`${URL}/voices`, {
      headers: { Authorization: `Bearer ${key}`, "Cartesia-Version": CURRENT_VERSION },
      params: { limit: 100, language, starting_after: cursor }, maxRedirects: 0, timeout: 10_000, signal,
    });
    const batch = catalogResponse.parse(response.data);
    for (const voice of batch.data) {
      const native = voice.language?.split("-")[0] === language?.split("-")[0] ||
        Boolean(voice.accents?.some((accent) => accent.is_native && accent.locale.split("-")[0] === language?.split("-")[0]));
      if (nativeOnly && language && !native) continue;
      results.push({ id: voice.id, nombre: voice.name, name: voice.name, idioma: voice.language ?? "",
        descripcion: voice.description ?? "", genero: voice.gender ?? "", nativa: native });
    }
    if (!batch.has_more || !batch.next_page || cursor === batch.next_page) break;
    cursor = batch.next_page;
  }
  return results;
}
