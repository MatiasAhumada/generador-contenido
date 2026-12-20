import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { StageFailure } from "@/server/errors/job-errors";
import { durationFor, SAMPLE_RATE } from "@/server/providers/cartesia";
import { dropRenderDirectory, makeRenderDirectory } from "@/server/storage/exports";
import type { AudioPart } from "./audio";
import { ffmpeg } from "./media-process";
import type { VoiceBeat } from "@/schemas/voice-direction.schema";

export function tempoChain(speed: number) {
  if (!Number.isFinite(speed) || speed <= 0) throw new StageFailure("SHORT_AUDIO_INVALID", "La velocidad de audio no es válida.");
  const filters = []; while (speed > 2) { filters.push("atempo=2"); speed /= 2; } while (speed < .5) { filters.push("atempo=0.5"); speed *= 2; }
  filters.push(`atempo=${speed}`); return filters.join(",");
}
export function allocateShortSeconds(parts: AudioPart[], total: number, directions: Record<string, VoiceBeat> = {}) {
  const durations = parts.map(part => durationFor(part.pcm)); const sum = durations.reduce((a, b) => a + b, 0);
  if (sum <= 0 || total <= 0) throw new StageFailure("SHORT_AUDIO_INVALID", "Falta audio válido para distribuir el tiempo.");
  const pauses = parts.map(part => { const direction = directions[part.blocks[0]]; return (direction?.pausa_antes ?? 0) + (direction?.pausa_despues ?? 0); });
  const requested = pauses.reduce((a, b) => a + b, 0); const scale = requested ? Math.min(1, total * .12 / requested) : 1;
  const pauseTotal = requested * scale; const minimum = Math.min(.5, total / (parts.length * 4));
  const slots = durations.map((duration, index) => minimum + (total - pauseTotal - minimum * parts.length) * duration / sum + pauses[index] * scale);
  let used = 0; return slots.map((seconds, index) => { const samples = index === slots.length - 1 ? Math.round(total * SAMPLE_RATE) - used : Math.floor(seconds * SAMPLE_RATE); used += samples; return samples / SAMPLE_RATE; });
}
export async function directShortAudio(part: AudioPart, seconds: number, direction: VoiceBeat, signal: AbortSignal): Promise<AudioPart> {
  const maxPauses = seconds * .2; const requested = direction.pausa_antes + direction.pausa_despues;
  const pauseScale = requested ? Math.min(1, maxPauses / requested) : 1;
  const before = direction.pausa_antes * pauseScale; const after = direction.pausa_despues * pauseScale;
  const available = seconds - before - after;
  let speed = Math.max(1, direction.ritmo, durationFor(part.pcm) / Math.max(.01, available - .04));
  const directory = await makeRenderDirectory();
  try {
    await writeFile(join(directory, "source.pcm"), part.pcm);
    let body = Buffer.alloc(0); let gain = 1;
    if (!direction.frases.length && direction.intencion === "mas_bajo") gain = .84;
    if (!direction.frases.length && direction.intencion === "alivio") gain = .95;
    // Never trim speech: compensate for atempo's sample rounding by measuring and retrying the local filter.
    for (let attempt = 0; attempt < 10; attempt++) {
      await ffmpeg(["-f", "s16le", "-ar", String(SAMPLE_RATE), "-ac", "1", "-i", "source.pcm", "-af", `${tempoChain(speed)},volume=${gain}`, "-f", "s16le", "-ar", String(SAMPLE_RATE), "-ac", "1", "directed.pcm"], directory, signal);
      body = await readFile(join(directory, "directed.pcm"));
      if (body.length <= Math.floor(available * SAMPLE_RATE) * 2) break;
      speed *= Math.max(1.01, durationFor(body) / available * 1.005);
    }
    if (body.length > Math.floor(available * SAMPLE_RATE) * 2) throw new StageFailure("SHORT_AUDIO_FIT_FAILED", "El ajuste local del audio no pudo verificarse. El texto y la toma original se conservaron.");
    const pcm = Buffer.alloc(Math.round(seconds * SAMPLE_RATE) * 2); const offset = Math.round(before * SAMPLE_RATE) * 2;
    if (offset + body.length > pcm.length) throw new StageFailure("SHORT_AUDIO_FIT_FAILED", "La duración ajustada no coincide con el presupuesto de audio.");
    body.copy(pcm, offset);
    return { ...part, pcm, directed: true, playbackRate: speed, originalSeconds: part.originalSeconds ?? durationFor(part.pcm), marks: part.marks.map(mark => ({ w: mark.w, s: Math.min(seconds, mark.s / speed + before), e: Math.min(seconds, mark.e / speed + before) })) };
  } finally { await dropRenderDirectory(directory); }
}
export async function fitShortAudio(part: AudioPart, seconds: number, signal: AbortSignal): Promise<AudioPart> {
  return directShortAudio(part, seconds, { intencion: "natural", pausa_antes: 0, pausa_despues: 0, ritmo: 1, frases: [] }, signal);
}
