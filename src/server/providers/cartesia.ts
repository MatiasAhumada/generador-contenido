import type { Readable } from "node:stream";
import { z } from "zod";
import { StageFailure } from "@/server/errors/job-errors";
import type { VoiceOptions } from "@/server/pipeline/text";
import { estimatedMarks, durationFor, wordMark, type WordMark, type Synthesis } from "@/server/domain/pcm";
const AUDIO_FRAME_BYTES = 2;
const MAX_AUDIO_BYTES = 44_100 * 2 * 900;
const eventShape = z.object({
  type: z.string().optional(), done: z.boolean().optional(), data: z.string().optional(),
  error: z.unknown().optional(), word_timestamps: z.object({
    words: z.array(z.string()), start: z.array(z.number()), end: z.array(z.number()),
  }).optional(),
}).loose();

function voiceName(language: string): string {
  if (language === "en") return "a892d232-f705-40d7-bc8d-e368b295ec2a";
  return "b042270c-d46f-4d4f-8fb0-7dd7c5fe5615";
}

export function effectiveVoiceId(options: VoiceOptions): string {
  return options.voz_id ?? voiceName(options.idioma);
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
