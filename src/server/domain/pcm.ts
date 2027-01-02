import { setTimeout as wait } from "node:timers/promises";
import { z } from "zod";
import { fixtureAudio, workerConfig } from "@/server/config/worker";
import { speedFactor, words, type VoiceOptions } from "@/server/pipeline/text";

export const SAMPLE_RATE = 44_100;
const AUDIO_FRAME_BYTES = 2;

export const wordMark = z.object({ w: z.string(), s: z.number().nonnegative(), e: z.number().nonnegative() })
  .refine((mark) => mark.e >= mark.s);
export type WordMark = { w: string; s: number; e: number };
export interface Synthesis { cost?: string; pcm: Buffer; marks: WordMark[]; estimated: boolean; }

export function durationFor(pcm: Buffer): number {
  return pcm.length / (SAMPLE_RATE * AUDIO_FRAME_BYTES);
}

export function estimatedMarks(text: string, duration: number): WordMark[] {
  const tokens = words(text);
  const each = duration / Math.max(tokens.length, 1);
  return tokens.map((word, index) => ({ w: word, s: index * each, e: (index + 1) * each }));
}

const testPulse = { frequencyHz: 440, amplitude: 1600, fadeSeconds: 0.01, durationSeconds: 0.12 };

function fixturePcm(frames: number, marks: WordMark[]) {
  const pcm = Buffer.alloc(frames * AUDIO_FRAME_BYTES);
  if (fixtureAudio() !== "pulse") return pcm;
  const fade = SAMPLE_RATE * testPulse.fadeSeconds;
  for (const mark of marks) {
    const start = Math.floor(mark.s * SAMPLE_RATE);
    const end = Math.min(frames, Math.floor(Math.min(mark.e, mark.s + testPulse.durationSeconds) * SAMPLE_RATE));
    for (let frame = start; frame < end; frame++) {
      const envelope = Math.min(1, (frame - start) / fade, (end - frame) / fade);
      const phase = (frame - start) * 2 * Math.PI * testPulse.frequencyHz / SAMPLE_RATE;
      pcm.writeInt16LE(Math.round(testPulse.amplitude * envelope * Math.sin(phase)), frame * AUDIO_FRAME_BYTES);
    }
  }
  return pcm;
}

export async function fixtureVoice(text: string, options: VoiceOptions, signal: AbortSignal): Promise<Synthesis> {
  await wait(workerConfig().fixtureDelayMs, undefined, { signal });
  const duration = Math.max(0.1, words(text).length / (2.5 * speedFactor(options.velocidad)));
  const frames = Math.floor(duration * SAMPLE_RATE);
  const marks = estimatedMarks(text, frames / SAMPLE_RATE);
  return { pcm: fixturePcm(frames, marks), marks, estimated: true };
}
