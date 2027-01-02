import { execFile } from "node:child_process";
import { rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import sharp from "sharp";
import { z } from "zod";
import { deliverySize, reviewPolicy as policy } from "@/constants/final-review.constant";
import { mediaEnvironment } from "./media-process";

const seconds = z.coerce.number().positive();
const probeSchema = z.object({
  format: z.object({ duration: seconds }),
  streams: z.array(z.object({
    codec_type: z.string(), codec_name: z.string(), duration: seconds.optional(),
    width: z.number().optional(), height: z.number().optional(),
  })),
});

export type ReviewShot = { id: string; t_in: number; t_out: number; direccion: string };

function meanDifference(first: Buffer, second: Buffer) {
  let sum = 0;
  for (const [index, channel] of first.entries()) sum += Math.abs(channel - second[index]);
  return sum / first.length;
}

async function contactSheet(directory: string, shots: ReviewShot[]) {
  const { thumbnailWidth: width, thumbnailHeight: height, columns } = policy;
  const layers: { input: string; top: number; left: number }[] = [];
  const samples: Buffer[] = [];
  const repeated: string[][] = [];
  for (const [index, shot] of shots.entries()) {
    const input = join(directory, `sample-${index + 1}.png`);
    layers.push({ input, top: Math.floor(index / columns) * height, left: index % columns * width });
    const pixels = await sharp(input).extract({ left: 0, top: 0, width, height: Math.floor(height * .65) })
      .resize(45, 52).removeAlpha().raw().toBuffer();
    const match = samples.findIndex(previous => meanDifference(previous, pixels) < policy.duplicateMeanDelta);
    if (match >= 0) repeated.push([shots[match].id, shot.id]);
    samples.push(pixels);
  }
  const sheet = await sharp({ create: { width: width * Math.min(columns, shots.length),
    height: height * Math.ceil(shots.length / columns), channels: 3, background: "black" } })
    .composite(layers).webp().toBuffer();
  return { sheet, repeated };
}

export async function inspectExport(directory: string, signal: AbortSignal, shots: ReviewShot[], duration: number, fps: number) {
  const options = { cwd: directory, signal, windowsHide: true, env: mediaEnvironment(), maxBuffer: 1024 * 1024 };
  const ffmpeg = process.env.STUDIO_FFMPEG_BINARY || "ffmpeg";
  const probe = process.env.STUDIO_FFPROBE_BINARY || join(dirname(ffmpeg), process.platform === "win32" ? "ffprobe.exe" : "ffprobe");
  const { stdout } = await promisify(execFile)(probe, ["-v", "error", "-show_streams", "-show_format", "-of", "json", "export.mp4"], options);
  const { streams, format } = probeSchema.parse(JSON.parse(stdout));
  const video = streams.find(stream => stream.codec_type === "video");
  const audio = streams.find(stream => stream.codec_type === "audio");
  const issues: string[] = [];
  if (!video || video.codec_name !== "h264" || video.width !== deliverySize.width || video.height !== deliverySize.height) issues.push("video");
  if (!audio || audio.codec_name !== "aac") issues.push("audio");
  const tolerance = Math.max(1 / fps, .025);
  if ([format.duration, video?.duration, audio?.duration].some(time => !time || Math.abs(time - duration) > tolerance)) issues.push("duracion");
  const metrics = { streams, duration: format.duration, cuts: [] as number[], black: [] as number[], silence: [] as number[], repeated: [] as string[][] };
  if (!video || !shots.length || shots.length > policy.maxShots) {
    issues.push("muestras");
    return { metrics, issues, sheet: null };
  }
  const frames = shots.map(shot => Math.floor((shot.t_in + shot.t_out) * fps / 2));
  const selection = frames.map(frame => `eq(n,${frame})`).join("+");
  const filters = [`scale=${policy.thumbnailWidth}:${policy.thumbnailHeight}`, `blackdetect=d=${policy.blackSeconds}:pic_th=0.9`,
    `scdet=t=${policy.cutThreshold}`, `select='${selection}'`];
  const args = ["-nostdin", "-hide_banner", "-nostats", "-y", "-i", "export.mp4", "-vf", filters.join(","),
    "-fps_mode", "vfr", "-start_number", "1", "sample-%d.png"];
  for (const index of shots.keys()) await rm(join(directory, `sample-${index + 1}.png`), { force: true });
  if (audio) args.push("-map", "0:a:0", "-af", `silencedetect=n=-45dB:d=${policy.silenceSeconds}`, "-f", "null", "-");
  const { stderr } = await promisify(execFile)(ffmpeg, args, options);
  metrics.black = Array.from(stderr.matchAll(/black_start:([\d.]+)/g), match => Number(match[1]));
  metrics.silence = Array.from(stderr.matchAll(/silence_start: ([\d.]+)/g), match => Number(match[1]));
  metrics.cuts = Array.from(stderr.matchAll(/lavfi\.scd\.time: ([\d.]+)/g), match => Number(match[1]));
  if (metrics.black.length) issues.push("negro");
  if (metrics.silence.length) issues.push("silencio");
  const unexpected = metrics.cuts.filter(time => !shots.some(shot => Math.abs(time - shot.t_in) <= 2 / fps));
  if (unexpected.length > shots.length) issues.push("cortes");
  const samples = await contactSheet(directory, shots).catch(() => null);
  if (!samples) {
    issues.push("muestras");
    return { metrics, issues, sheet: null };
  }
  metrics.repeated = samples.repeated;
  if (metrics.repeated.length) issues.push("escena_repetida");
  return { metrics, issues, sheet: samples.sheet };
}
