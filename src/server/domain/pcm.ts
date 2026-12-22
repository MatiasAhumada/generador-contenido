import { setTimeout as wait } from "node:timers/promises";
import { z } from "zod";
import { workerConfig } from "@/server/config/worker";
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

export async function fixtureVoice(text: string, options: VoiceOptions, signal: AbortSignal): Promise<Synthesis> {
  await wait(workerConfig().fixtureDelayMs, undefined, { signal });
  const duration = Math.max(0.1, words(text).length / (2.5 * speedFactor(options.velocidad)));
  const frames = Math.floor(duration * SAMPLE_RATE);
  return { pcm: Buffer.alloc(frames * AUDIO_FRAME_BYTES), marks: estimatedMarks(text, frames / SAMPLE_RATE), estimated: true };
}
