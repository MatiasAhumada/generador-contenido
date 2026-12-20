import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { ProviderRejected, StageFailure } from "@/server/errors/job-errors";
import { providerKey } from "@/server/services/provider.service";
import { dropRenderDirectory, makeRenderDirectory } from "@/server/storage/exports";
import { ffmpeg } from "@/server/pipeline/media-process";
import { SAMPLE_RATE, type Synthesis } from "./cartesia";

export const speechModel = z.enum(["elevenlabs/eleven-v4-turbo", "elevenlabs/eleven-v4"]);
const publishedModel = z.object({ id: speechModel, output_modalities: z.array(z.object({ type: z.string(), supported_parameters: z.object({
  voice: z.object({ type: z.literal("enum"), values: z.array(z.string()) }),
  response_format: z.object({ values: z.array(z.string()) }),
  timestamp_granularities: z.object({ values: z.array(z.string()) }),
}) }).passthrough()) });
const timedAudio = z.object({ audio: z.string().min(1).max(14_000_000), media_type: z.literal("audio/mpeg"),
  words: z.array(z.object({ text: z.string().min(1), start: z.number().nonnegative(), end: z.number().nonnegative() })).min(1).max(5000) });
const BASE = "https://openrouter.ai/api/v1/audio/speech";

export async function openRouterSpeechVoices(model: z.output<typeof speechModel>, signal?: AbortSignal) {
  const response = await fetch(`${BASE}/models/${model}`, { signal: signal ?? AbortSignal.timeout(12_000), redirect: "error" });
  if (!response.ok) throw new ProviderRejected("OPENROUTER_SPEECH_CATALOG", "No se pudo verificar el catálogo de voces de OpenRouter.");
  const raw = await response.text();
  if (raw.length > 1_000_000) throw new StageFailure("OPENROUTER_SPEECH_CATALOG", "El catálogo de voces excede el tamaño permitido.");
  const parsed = publishedModel.safeParse(JSON.parse(raw));
  const speech = parsed.success && parsed.data.id === model ? parsed.data.output_modalities.find(entry => entry.type === "speech") : undefined;
  const options = speech?.supported_parameters;
  if (!options?.voice.values.length || !options.response_format.values.includes("mp3") || !options.timestamp_granularities.values.includes("word"))
    throw new ProviderRejected("OPENROUTER_SPEECH_CAPABILITY", "El modelo no acredita voz, MP3 y marcas por palabra; elegí otro modelo.");
  return options.voice.values;
}

export async function synthesizeOpenRouterSpeech(studio: string, input: { text: string; model: z.output<typeof speechModel>; voice: string }, signal: AbortSignal): Promise<Synthesis> {
  const voices = await openRouterSpeechVoices(input.model, signal);
  if (!voices.includes(input.voice)) throw new ProviderRejected("OPENROUTER_VOICE_UNAVAILABLE", "La voz elegida no figura en el catálogo actual de OpenRouter.");
  const key = await providerKey(studio, "openrouter");
  if (!key) throw new ProviderRejected("OPENROUTER_CONFIG", "Conectá OpenRouter para generar la voz de este short.");
  const response = await fetch(BASE, { method: "POST", signal: AbortSignal.any([signal, AbortSignal.timeout(120_000)]), redirect: "error",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: input.model, input: input.text, voice: input.voice, response_format: "mp3", timestamp_granularities: ["word"],
      provider: { options: { elevenlabs: { language_code: "es" } } } }) });
  if (response.status === 402) throw new ProviderRejected("OPENROUTER_BALANCE", "OpenRouter indicó saldo insuficiente para la voz.");
  if (response.status === 429) throw new ProviderRejected("OPENROUTER_RATE_LIMIT", "OpenRouter limitó la voz. Esperá antes de reintentar manualmente.");
  if (response.status === 401 || response.status === 403) throw new ProviderRejected("OPENROUTER_AUTH", "OpenRouter rechazó la clave o el acceso al modelo de voz.");
  if (!response.ok) throw new ProviderRejected("OPENROUTER_SPEECH_REJECTED", "OpenRouter rechazó la voz; verificá modelo y catálogo.");
  const raw = await response.text();
  if (raw.length > 14_500_000) throw new StageFailure("OPENROUTER_SPEECH_INVALID", "La respuesta de voz excede el tamaño permitido.");
  const parsed = timedAudio.safeParse(JSON.parse(raw));
  if (!parsed.success) throw new StageFailure("OPENROUTER_SPEECH_INVALID", "OpenRouter no devolvió audio MP3 con marcas verificables.");
  const mp3 = Buffer.from(parsed.data.audio, "base64");
  if (!mp3.length || mp3.length > 10_000_000) throw new StageFailure("OPENROUTER_SPEECH_INVALID", "El audio de OpenRouter está vacío o excede el límite.");
  const directory = await makeRenderDirectory();
  try {
    await writeFile(join(directory, "speech.mp3"), mp3);
    await ffmpeg(["-i", "speech.mp3", "-f", "s16le", "-ar", String(SAMPLE_RATE), "-ac", "1", "speech.pcm"], directory, signal);
    const pcm = await readFile(join(directory, "speech.pcm"));
    const duration = pcm.length / (SAMPLE_RATE * 2);
    const marks = parsed.data.words.map(word => ({ w: word.text, s: word.start, e: word.end }));
    if (duration < .1 || duration > 120 || marks.some(mark => mark.e < mark.s || mark.e > duration + .25))
      throw new StageFailure("OPENROUTER_SPEECH_INVALID", "La duración y las marcas de voz no coinciden.");
    return { pcm, marks, estimated: false };
  } finally { await dropRenderDirectory(directory); }
}
