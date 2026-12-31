import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { localDuration } from "@/constants/animation.constant";
import { requireLocalTiming } from "@/server/domain/narration";
import { SAMPLE_RATE } from "@/server/domain/pcm";
import { captureCartoonFrames } from "@/server/pipeline/cartoon-probe";
import { ffmpeg, mediaEnvironment } from "@/server/pipeline/media-process";
import { pilotFps, pilotTimeline } from "./cartoon-pilot";

const seconds = localDuration.target;
const frames = seconds * pilotFps;

for (const version of ["dense", "short"] as const) {
  test("continuidad, subtítulos y gestos " + version, () => {
    const timeline = pilotTimeline(version);
    assert.throws(() => requireLocalTiming(timeline));
    assert.equal(timeline.cuts.length, 20);
    assert.equal(new Set(timeline.cuts.map(cut => cut.stage)).size, 5);
    assert.ok(timeline.cuts[0].end <= 2);
    for (const [index, cut] of timeline.cuts.entries()) {
      assert.equal(cut.start, timeline.cuts[index - 1]?.end ?? 0);
      const start = Math.ceil(cut.start * pilotFps);
      assert.equal(timeline.poseAt(start).shot, cut.shot);
      if (start) assert.notEqual(timeline.poseAt(start - 1).shot, cut.shot);
      assert.ok(timeline.poseAt(Math.round((cut.start + cut.end) * pilotFps / 2)).lift > .98);
    }
    for (const word of timeline.words) {
      assert.equal(timeline.poseAt(Math.ceil(word.s * pilotFps)).caption, word.visible);
    }
    assert.equal(timeline.poseAt(frames - 1).caption, "");
  });

  test("exportación local simulada " + version, async () => {
    const start = performance.now();
    const timeline = pilotTimeline(version);
    const root = join(process.cwd(), ".local", "cartoon-pilot");
    await mkdir(root, { recursive: true });
    const cwd = await mkdtemp(join(root, "frames-"));
    const signal = new AbortController().signal;
    try {
      const audio = Buffer.alloc(seconds * SAMPLE_RATE * 2);
      const metadata = JSON.stringify(timeline);
      await writeFile(join(root, version + ".json"), metadata);
      await writeFile(join(cwd, "voice.pcm"), audio);
      const ready = performance.now();
      let bytes = audio.length + Buffer.byteLength(metadata);
      await captureCartoonFrames(cwd, frames, timeline.poseAt, signal, (frame, size) => {
        bytes += size;
        if (frame % (pilotFps * 10) === 0) console.info(version, frame);
      });
      const captured = performance.now();
      const output = join(root, version + ".mp4");
      await ffmpeg(["-framerate", String(pilotFps), "-i", "%d.png", "-f", "s16le", "-ar",
        String(SAMPLE_RATE), "-ac", "1", "-i", "voice.pcm", "-c:v", "libx264", "-threads", "2",
        "-pix_fmt", "yuv420p", "-c:a", "aac", output], cwd, signal);
      const encoded = performance.now();
      const streams = execFileSync("ffprobe", ["-v", "error", "-count_frames", "-show_entries",
        "stream=codec_type,duration,nb_read_frames", "-of", "csv=p=0", output],
      { encoding: "utf8", env: mediaEnvironment(), windowsHide: true }).trim().split(/\r?\n/);
      assert.equal(streams[0], `video,${seconds.toFixed(6)},${frames}`);
      const [kind, duration, count] = streams[1].split(",");
      assert.equal(kind, "audio");
      assert.ok(Number(count) > 0 && Math.abs(Number(duration) - seconds) < 1 / pilotFps);
      console.info({ version, streams, words: timeline.words.length, peakBytes: bytes + (await stat(output)).size,
        nodePeakKiB: process.resourceUsage().maxRSS, preparationMs: ready - start, captureMs: captured - ready,
        encodeMs: encoded - captured, verifyMs: performance.now() - encoded });
    } finally {
      await rm(cwd, { recursive: true, force: true });
    }
  });
}
