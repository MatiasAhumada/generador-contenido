import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { deliverySize } from "@/constants/final-review.constant";
import { graphicsOptions } from "@/server/domain/visual";
import { requireLocalTiming } from "@/server/domain/narration";
import { subtitles } from "@/server/pipeline/render";
import { ffmpeg } from "@/server/pipeline/media-process";
import { inspectExport } from "@/server/pipeline/export-inspection";
import { reviewedExport } from "@/server/pipeline/final-review";

const signal = new AbortController().signal;
const fps = 4;
const script = ["Mirá", "Ahora"];
const audio = {
  estimadas: false, simulado: false, duracion: 57.2,
  palabras: [{ w: "Mirá", s: .1, e: 1.9 }, { w: "Ahora", s: 2, e: 56.65 }],
  bloques: [{ texto: script[0], t_in: 0, t_out: 2 }, { texto: script[1], t_in: 2, t_out: 56.65 }],
};
const ass = subtitles([{ subtitulos: [{ texto: script[0], t_in: .1, t_out: 1.9 }] }], deliverySize, graphicsOptions.parse({})).text;
const outside = ass.replace(",,Mirá", ",,{\\pos(2000,2500)}Mirá");

async function fixture(directory: string, duration: number, color: string) {
  const shots = [{ id: "S001", t_in: 0, t_out: 2, direccion: "Rojo" },
    { id: "S002", t_in: 2, t_out: duration, direccion: "Verde" }];
  for (const [index, shot] of shots.entries()) {
    const background = ["red", color][index];
    await ffmpeg(["-f", "lavfi", "-i", `color=${background}:s=1080x1920:r=${fps}:d=${shot.t_out - shot.t_in}`,
      "-c:v", "libx264", "-threads", "2", "-preset", "ultrafast", `${shot.id}.mp4`], directory, signal);
  }
  await writeFile(join(directory, "clips.txt"), shots.map(shot => `file '${shot.id}.mp4'`).join("\n"));
  const mixed = { inputs: ["-f", "lavfi", "-i", `sine=frequency=440:duration=${duration}`], filter: "[1:a]anull[voice]", label: "[voice]" };
  return { shots, mixed };
}

test("local medido, ASS fuera del cuadro, una corrección sin compras y nueva revisión", async context => {
  const directory = await mkdtemp(join(tmpdir(), "delta-final-"));
  context.after(() => rm(directory, { recursive: true, force: true }));
  const duration = requireLocalTiming(audio);
  assert.equal(duration, 57);
  assert.throws(() => requireLocalTiming({ ...audio, estimadas: true }));
  assert.throws(() => requireLocalTiming({ ...audio, simulado: true }));
  const { shots, mixed } = await fixture(directory, duration, "lime");
  let calls = 0;
  const result = await reviewedExport(directory, signal, mixed, { mode: "local", duration, fps, shots, script },
    corrected => { return corrected ? ass : outside; }, async (plan, metrics, sheet) => {
      calls++;
      assert.deepEqual(plan.script, script);
      assert.equal(metrics.duration, 57);
      assert.ok(sheet.length);
      return { problemas: [] };
    }, true);
  assert.equal(calls, 2);
  assert.deepEqual(result.report.attempts.map(attempt => attempt.issues), [["subtitulos"], []]);
  assert.equal(result.pending, false);
  assert.equal(result.report.visualBudgetUsd, 0);
  assert.equal(result.report.audioEscuchado, false);
  await ffmpeg(["-i", "export.mp4", "-an", "-c:v", "copy", "mute.mp4"], directory, signal);
  await ffmpeg(["-i", "mute.mp4", "-c:v", "copy", "export.mp4"], directory, signal);
  assert.ok((await inspectExport(directory, signal, shots, duration, fps)).issues.includes("audio"));
});

test("premium repetido con subtítulo persistente queda en revisión al segundo intento", async context => {
  const directory = await mkdtemp(join(tmpdir(), "delta-final-"));
  context.after(() => rm(directory, { recursive: true, force: true }));
  const duration = 35;
  const { shots, mixed } = await fixture(directory, duration, "red");
  const result = await reviewedExport(directory, signal, mixed, { mode: "premium", duration, fps, shots, script },
    () => outside, async () => ({ problemas: ["continuidad"] }), true);
  assert.equal(result.pending, true);
  assert.equal(result.report.attempts.length, 2);
  for (const attempt of result.report.attempts) {
    assert.deepEqual(attempt.issues, ["escena_repetida", "subtitulos", "continuidad"]);
  }
});
