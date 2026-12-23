import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { SAMPLE_RATE, durationFor } from "@/server/domain/pcm";
import { graphicsOptions } from "@/server/domain/visual";
import { directShortAudio } from "@/server/pipeline/short-audio";
import { duckMusic } from "@/server/pipeline/short-music";
import { subtitles } from "@/server/pipeline/render";

const signal = new AbortController().signal;
const beat = { intencion: "natural", pausa_antes: .25, pausa_despues: .4, ritmo: 1, frases: [] } as const;

test("dos ritmos, pausas y marcas de pulsos medidos con menos de 100 ms de error", async t => {
  const pcm = Buffer.alloc(16 * SAMPLE_RATE * 2);
  const marks = ["25", "pausa", "última"].map((w, i) => ({ w, s: .5 + i * 7.5, e: .9 + i * 7.5 }));
  for (const mark of marks) {
    for (let i = Math.round(mark.s * SAMPLE_RATE); i < mark.e * SAMPLE_RATE; i++) {
      pcm.writeInt16LE(Math.round(12000 * Math.sin(i * .1)), i * 2);
    }
  }
  for (const speed of [1.25, 1.5] as const) {
    const direction = { ...beat, frases: [] };
    const part = await directShortAudio({ id: "SB001", blocks: ["B001"], pcm, marks, estimated: false }, 5, direction, signal, speed);
    assert.equal(await directShortAudio(part, 5, direction, signal, speed), part);
    assert.ok(Math.abs(durationFor(part.pcm) - (16 / speed + .65)) < .1);
    let peak = 0;
    for (const mark of part.marks) {
      let i = Math.round((mark.s - .2) * SAMPLE_RATE);
      while (i < part.pcm.length / 2 && Math.abs(part.pcm.readInt16LE(i * 2)) < 500) i++;
      peak = Math.max(peak, Math.abs(i / SAMPLE_RATE - mark.s));
    }
    t.diagnostic(`${speed}×: ${(peak * 1000).toFixed(1)} ms`);
    assert.ok(peak < .1);
  }
});

test("la música local baja durante la narración", () => {
  const graph = ["[0:a]anull[voice]", ...duckMusic(.5, 3), "[narration]anullsink"].join(";");
  const pcm = execFileSync("ffmpeg", ["-loglevel", "error", "-f", "lavfi", "-i",
    "sine=duration=3,volume=0:enable='lt(t,1)'", "-f", "lavfi", "-i", "anullsrc=d=3",
    "-f", "lavfi", "-i", "sine=duration=3", "-filter_complex", graph, "-map", "[music]", "-f", "s16le", "pipe:1"], { windowsHide: true });
  function energy(second: number) {
    let sum = 0;
    for (let i = second * SAMPLE_RATE; i < (second + .5) * SAMPLE_RATE; i++) sum += Math.abs(pcm.readInt16LE(i * 2));
    return sum;
  }
  assert.ok(energy(2) < energy(0) * .6);
});

test("ASS de dos líneas dentro de la zona segura en fotogramas verticales", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "delta-ass-"));
  try {
    const texto = "WWWWWWWWWWWWWWWWWWWWWW 25 personas llegaron. La última palabra";
    const size = { width: 360, height: 640 };
    const result = subtitles([{ subtitulos: [{ texto, t_in: 0, t_out: 6 }] }], size, graphicsOptions.parse({}), true);
    assert.ok(result.lines.length > 1);
    await writeFile(join(cwd, "subtitulos.ass"), result.text);
    for (const [index, line] of result.lines.entries()) {
      assert.ok(line.split("\\N").length <= 2);
      const time = (index + .5) * 6 / result.lines.length;
      const frame = execFileSync("ffmpeg", ["-loglevel", "error", "-f", "lavfi", "-i", "color=black:s=360x640:d=6",
        "-vf", "ass=subtitulos.ass", "-ss", String(time), "-frames:v", "1", "-pix_fmt", "gray", "-f", "rawvideo", "pipe:1"], { cwd, windowsHide: true });
      assert.ok(frame.some(pixel => pixel > 100));
      assert.ok(frame.every((pixel, i) => pixel < 30 || (i % 360 >= 36 && i % 360 < 324 && i >= 64 * 360 && i < 512 * 360)));
    }
  } finally { await rm(cwd, { recursive: true, force: true }); }
});
