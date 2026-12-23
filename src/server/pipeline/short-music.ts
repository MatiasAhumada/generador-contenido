import { SAMPLE_RATE } from "@/server/domain/pcm";
import type { ShortPlan } from "@/interfaces/short.interface";
import { encodeWav } from "./audio";

export function shortMusic(plan: ShortPlan["musica"], duration: number): Buffer {
  const samples = Math.round(duration * SAMPLE_RATE);
  const pcm = Buffer.alloc(samples * 2);
  const beat = 60 / plan.bpm;
  for (let sample = 0; sample < samples; sample++) {
    const time = sample / SAMPLE_RATE;
    const position = Math.floor(time / beat);
    const local = time % beat;
    const note = plan.notas[position % plan.notas.length];
    const frequency = 440 * 2 ** ((note - 69) / 12);
    const envelope = Math.min(1, local / 0.025) * Math.exp(-local * 3 / beat);
    const edge = Math.min(1, time / 0.5, (duration - time) / 0.6);
    const bass = Math.sin(2 * Math.PI * frequency * time) * 0.30;
    const upper = Math.sin(2 * Math.PI * frequency * 2 * time) * 0.16;
    const pulse = Math.sin(2 * Math.PI * 65 * local) * Math.exp(-local * 35) * 0.12;
    pcm.writeInt16LE(Math.round((envelope * (bass + upper) + pulse) * edge * 15000), sample * 2);
  }
  return encodeWav(pcm);
}

export function duckMusic(volume: number, duration: number) {
  return [
    "[voice]asplit=2[narration][control]",
    `[2:a]volume=${volume},atrim=duration=${duration}[bed]`,
    "[bed][control]sidechaincompress=threshold=0.025:ratio=8:attack=10:release=250[music]",
  ];
}
