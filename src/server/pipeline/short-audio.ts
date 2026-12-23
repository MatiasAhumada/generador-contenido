import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { StageFailure } from "@/server/errors/job-errors";
import { durationFor, SAMPLE_RATE } from "@/server/domain/pcm";
import { dropRenderDirectory, makeRenderDirectory } from "@/server/storage/exports";
import type { AudioPart } from "./audio";
import { ffmpeg } from "./media-process";
import type { VoiceBeat } from "@/schemas/voice-direction.schema";

export function allocateShortSeconds(parts: AudioPart[], total: number, directions: Record<string, VoiceBeat> = {}) {
  const durations = parts.map(part => durationFor(part.pcm)); const sum = durations.reduce((a, b) => a + b, 0);
  if (sum <= 0 || total <= 0) throw new StageFailure("SHORT_AUDIO_INVALID", "Falta audio válido para distribuir el tiempo.");
  const pauses = parts.map(part => { const direction = directions[part.blocks[0]]; return (direction?.pausa_antes ?? 0) + (direction?.pausa_despues ?? 0); });
  const requested = pauses.reduce((a, b) => a + b, 0); const scale = requested ? Math.min(1, total * .12 / requested) : 1;
  const pauseTotal = requested * scale; const minimum = Math.min(.5, total / (parts.length * 4));
  const slots = durations.map((duration, index) => minimum + (total - pauseTotal - minimum * parts.length) * duration / sum + pauses[index] * scale);
  let used = 0; return slots.map((seconds, index) => { const samples = index === slots.length - 1 ? Math.round(total * SAMPLE_RATE) - used : Math.floor(seconds * SAMPLE_RATE); used += samples; return samples / SAMPLE_RATE; });
}
export async function directShortAudio(part: AudioPart, seconds: number, direction: VoiceBeat, signal: AbortSignal, speed: 1.25 | 1.5 = 1.25): Promise<AudioPart> {
  if (part.directed) return part;
  if (!part.pcm.length) throw new StageFailure("SHORT_AUDIO_INVALID", "Falta audio para dirigir la narración.");
  const before = Math.round(direction.pausa_antes * SAMPLE_RATE);
  const after = Math.round(direction.pausa_despues * SAMPLE_RATE);
  const directory = await makeRenderDirectory();
  try {
    await writeFile(join(directory, "source.pcm"), part.pcm);
    let gain = 1;
    if (!direction.frases.length && direction.intencion === "mas_bajo") gain = .84;
    if (!direction.frases.length && direction.intencion === "alivio") gain = .95;
    await ffmpeg(["-f", "s16le", "-ar", String(SAMPLE_RATE), "-ac", "1", "-i", "source.pcm",
      "-af", `atempo=${speed},volume=${gain}`, "-f", "s16le", "directed.pcm"], directory, signal);
    const body = await readFile(join(directory, "directed.pcm"));
    if (!body.length) throw new StageFailure("SHORT_AUDIO_INVALID", "La toma procesada está vacía.");
    const pcm = Buffer.alloc(Math.max(Math.round(seconds * SAMPLE_RATE) * 2, body.length + (before + after) * 2));
    body.copy(pcm, before * 2);
    const originalSeconds = durationFor(part.pcm);
    const measured = durationFor(body);
    const time = (value: number) => before / SAMPLE_RATE + measured * Math.min(1, value / originalSeconds);
    const marks = part.marks.map(mark => ({ w: mark.w, s: time(mark.s), e: time(mark.e) }));
    return { ...part, pcm, marks, directed: true, playbackRate: speed, originalSeconds };
  } finally { await dropRenderDirectory(directory); }
}
export async function fitShortAudio(part: AudioPart, seconds: number, signal: AbortSignal): Promise<AudioPart> {
  return directShortAudio(part, seconds, { intencion: "natural", pausa_antes: 0, pausa_despues: 0, ritmo: 1, frases: [] }, signal);
}
