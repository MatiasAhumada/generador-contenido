import { usdInput } from "@/server/domain/money";
import type { SpeechCapability } from "@/interfaces/media.interface";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { ProviderRejected, StageFailure } from "@/server/errors/job-errors";
import axios from "axios";
import { catalogLimits, headers, mediaBase, mediaResponse } from "./openrouter-client";
import { speechModel, type SpeechModel } from "@/schemas/speech.schema";
import { dropRenderDirectory, makeRenderDirectory } from "@/server/storage/exports";
import { ffmpeg } from "@/server/pipeline/media-process";
import { durationFor, estimatedMarks, SAMPLE_RATE, type Synthesis } from "@/server/domain/pcm";

export { speechModel };

const publishedModel = z.object({ id: speechModel, output_modalities: z.array(z.unknown()) });
const speechOutput = z.object({ type: z.literal("speech"), supported_parameters: z.object({
  voice: z.object({ type: z.literal("enum"), values: z.array(z.string().trim().min(1).max(128)) }),
  response_format: z.object({ values: z.array(z.string()) }),
  timestamp_granularities: z.object({ values: z.array(z.string()) }),
}) });
const timedAudio = z.object({ usage: z.object({ cost: usdInput.nullish() }).nullish(), audio: z.base64().min(1).max(14_000_000), media_type: z.literal("audio/mpeg"),
  words: z.array(z.object({ text: z.string().min(1), start: z.number().nonnegative(), end: z.number().nonnegative() })).max(5000).nullish() });
const BASE = mediaBase + "/audio/speech";

export async function openRouterSpeechVoices(model: SpeechModel, signal?: AbortSignal) {
  const response = await mediaResponse(axios.get<unknown>(BASE + "/models/" + speechModel.parse(model), { ...catalogLimits, signal }), signal, true);
  const parsed = publishedModel.safeParse(response.data);
  if (!parsed.success || parsed.data.id !== model) throw new ProviderRejected("OPENROUTER_SPEECH_CATALOG", "Catálogo vacío o incompatible. Actualizá el catálogo o elegí otro modelo de voz.");
  const outputs = parsed.data.output_modalities.map(entry => speechOutput.safeParse(entry));
  const options = outputs.find(entry => entry.success)?.data.supported_parameters;
  if (!options?.voice.values.length || !options.response_format.values.includes("mp3") || !options.timestamp_granularities.values.includes("word"))
    throw new ProviderRejected("OPENROUTER_SPEECH_CAPABILITY", "El modelo no acredita voz, MP3 y marcas por palabra; elegí otro modelo.");
  return options.voice.values;
}

export async function synthesizeOpenRouterSpeech(studio: string, input: { text: string; model: SpeechModel; voice: string }, signal: AbortSignal, authorize = headers): Promise<Synthesis> {
  const voices = await openRouterSpeechVoices(input.model, signal);
  if (!voices.includes(input.voice)) throw new ProviderRejected("OPENROUTER_VOICE_UNAVAILABLE", "La voz ya no figura en OpenRouter. Elegí otra del catálogo actual.");
  const response = await mediaResponse(axios.post<unknown>(BASE, {
    model: input.model, input: input.text, voice: input.voice, response_format: "mp3", timestamp_granularities: ["word"],
    provider: { allow_fallbacks: false, options: { elevenlabs: { language_code: "es" } } },
  }, { headers: await authorize(studio), signal, timeout: 120_000, maxRedirects: 0, maxContentLength: 14_500_000 }), signal);
  const parsed = timedAudio.safeParse(response.data);
  if (!parsed.success) throw new StageFailure("OPENROUTER_SPEECH_INVALID", "OpenRouter no devolvió audio MP3 con marcas verificables.");
  const mp3 = Buffer.from(parsed.data.audio, "base64");
  if (!mp3.length || mp3.length > 10_000_000) throw new StageFailure("OPENROUTER_SPEECH_INVALID", "El audio de OpenRouter está vacío o excede el límite.");
  const directory = await makeRenderDirectory();
  try {
    await writeFile(join(directory, "speech.mp3"), mp3);
    await ffmpeg(["-i", "speech.mp3", "-f", "s16le", "-ar", String(SAMPLE_RATE), "-ac", "1", "speech.pcm"], directory, signal);
    const pcm = await readFile(join(directory, "speech.pcm"));
    const duration = durationFor(pcm);
    const marks = (parsed.data.words ?? []).map(word => ({ w: word.text, s: word.start, e: word.end }));
    if (duration < .1 || duration > 120 || marks.some((mark, index) => mark.s < (marks[index - 1]?.s ?? 0) || mark.e <= mark.s || mark.e > duration + .25))
      throw new StageFailure("OPENROUTER_SPEECH_INVALID", "La duración y las marcas de voz no coinciden.");
    return { pcm, marks: marks.length ? marks : estimatedMarks(input.text, duration), estimated: !marks.length, cost: parsed.data.usage?.cost ?? undefined };
  } finally { await dropRenderDirectory(directory); }
}

export const speech: SpeechCapability = {
  voices: openRouterSpeechVoices,
  synthesize: synthesizeOpenRouterSpeech,
};
