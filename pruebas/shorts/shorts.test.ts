import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join, resolve } from "node:path";
import { test } from "node:test";
import { SHORT_DURATIONS } from "@/constants/shorts.constant";
import { fixtureShortPlan, validateShortPlan } from "@/server/domain/short";
import { shortRequestSchema } from "@/schemas/short.schema";
import { encodeWav, wavPcm } from "@/server/pipeline/audio";
import { fitShortAudio } from "@/server/pipeline/short-audio";
import { shortMusic } from "@/server/pipeline/short-music";
import { durationFor, SAMPLE_RATE } from "@/server/domain/pcm";
import { codexJson } from "@/server/providers/codex";

test("los presets respetan 30/45/60 segundos, escenas de 5 s y distinguen investigación simulada", () => {
  for (const duration of SHORT_DURATIONS) {
    const profile = { version: 1 as const, duration, style: "editorial" as const };
    const plan = validateShortPlan(fixtureShortPlan("Por qué los pulpos tienen tres corazones", profile), profile);
    assert.equal(plan.bloques.length * 5, duration);
    assert.ok(plan.investigacion.simulada);
    assert.equal(plan.investigacion.fuentes.length, 0);
    const live = structuredClone(plan);
    live.investigacion.simulada = false;
    assert.throws(() => validateShortPlan(live, profile), /dos fuentes/);
    assert.equal(durationFor(wavPcm(shortMusic(plan.musica, duration))), duration);
  }
  assert.ok(!shortRequestSchema.safeParse({ idea: "Un tema demasiado corto", duracion: 40, estilo: "editorial" }).success);
  assert.ok(!shortRequestSchema.safeParse({ idea: "Un short con referencias", duracion: 30, estilo: "editorial", referencias: ["foto.jpg"] }).success);
  const pcm = wavPcm(shortMusic({ bpm: 96, notas: [48, 55, 60, 64], caracter: "curioso" }, 1));
  assert.ok(pcm.some((value) => value > 0), "La banda sonora debe contener audio, no silencio.");
});

test("ajusta voz sin cortar palabras y conserva las marcas dentro de los cinco segundos", async () => {
  const part = { id: "SB001", blocks: ["B001"], pcm: Buffer.alloc(SAMPLE_RATE * 2 * 6),
    marks: [{ w: "prueba", s: 0.5, e: 5.9 }], estimated: false };
  const fitted = await fitShortAudio(part, 5, new AbortController().signal);
  assert.equal(durationFor(fitted.pcm), 5);
  assert.ok(fitted.marks[0].e < 5);
  assert.ok(fitted.marks[0].s < part.marks[0].s);
  assert.equal(durationFor(wavPcm(encodeWav(fitted.pcm))), 5);
  const longTake = await fitShortAudio({
    ...part,
    pcm: Buffer.alloc(SAMPLE_RATE * 2 * 15),
    marks: [...part.marks, { w: "final", s: 14, e: 14.9 }],
  }, 5, new AbortController().signal);
  assert.ok(Math.abs(durationFor(longTake.pcm) - 12) < .1);
  assert.equal(longTake.originalSeconds, 15);
  assert.equal(longTake.playbackRate, 1.25);
  assert.deepEqual(longTake.marks.map(mark => mark.w), ["prueba", "final"]);
  const last = longTake.marks[1];
  assert.ok(last.s > longTake.marks[0].e && last.s < last.e && last.e <= durationFor(longTake.pcm));
});

test("Codex investiga con búsqueda live, mantiene el sandbox y rechaza una investigación sin herramienta", async () => {
  const root = await mkdtemp(join(tmpdir(), "delta-short-codex-"));
  const before = { binary: process.env.STUDIO_CODEX_BINARY, root: process.env.STUDIO_CODEX_HOME_ROOT, providers: process.env.STUDIO_PROVIDER_ACCOUNTS };
  try {
    Object.assign(process.env, { STUDIO_CODEX_BINARY: resolve("pruebas/shorts/fake-codex.mjs"), STUDIO_CODEX_HOME_ROOT: root, STUDIO_PROVIDER_ACCOUNTS: "{}" });
    const studio = "short-test-studio";
    await mkdir(join(root, studio));
    const model = { model: "gpt-6-luna", effort: "high" };
    assert.deepEqual(await codexJson(studio, model, "research", new AbortController().signal, true), { ready: true });
    const calls = (await readFile(join(root, studio, "calls.jsonl"), "utf8")).trim().split("\n").map((line) => JSON.parse(line) as string[]);
    assert.ok(calls[0].includes('web_search="live"'));
    assert.ok(calls[0].includes("read-only"));
    assert.ok(calls[0].includes("--ignore-user-config"));
    assert.ok(calls[0].includes("shell_tool"));
    await assert.rejects(codexJson(studio, model, "without-search", new AbortController().signal, true), /no confirmó/);
  } finally {
    for (const [name, value] of Object.entries({ STUDIO_CODEX_BINARY: before.binary, STUDIO_CODEX_HOME_ROOT: before.root, STUDIO_PROVIDER_ACCOUNTS: before.providers })) {
      if (value) process.env[name] = value;
      else delete process.env[name];
    }
    assert.ok(isAbsolute(root) && resolve(root).startsWith(resolve(tmpdir())) && root.includes("delta-short-codex-"));
    await rm(root, { recursive: true, force: true });
  }
});
