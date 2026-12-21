import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { benchmarkPlans, compareBenchmark } from "@/server/domain/codex-benchmark";
import { collectVariant } from "@/server/services/codex-benchmark.service";
import { codexTokens } from "@/server/providers/codex";

const current = { modelo: "gpt-base", esfuerzo: "medium" };
const alternative = { modelo: "gpt-plus", esfuerzo: "high" };
const catalog = [current, alternative].map(({ modelo }) => ({
  model: modelo, isDefault: modelo === current.modelo, displayName: modelo, description: "",
  defaultReasoningEffort: "medium",
  supportedReasoningEfforts: ["medium", "high"].map((reasoningEffort) => ({ reasoningEffort, description: "" })),
}));

test("catálogo, esfuerzo admitido y telemetría incompleta", () => {
  assert.throws(() => benchmarkPlans([], current, alternative), { code: "CODEX_MODEL_UNAVAILABLE" });
  assert.throws(() => benchmarkPlans(catalog, current, { ...alternative, esfuerzo: "ultra" }), { code: "CODEX_EFFORT_UNAVAILABLE" });
  assert.throws(() => benchmarkPlans(catalog, current, current), { code: "CODEX_NO_UPGRADE" });
  assert.equal(codexTokens(""), null);
  const event = JSON.stringify({ type: "turn.completed", usage: { input_tokens: 20, cached_input_tokens: 10, output_tokens: 5 } });
  assert.equal(codexTokens([event, event].join("\n")), 50);
  assert.equal(codexTokens([event, '{"type":"turn.completed"}'].join("\n")), null);
});

test("24 ejecuciones simuladas, umbrales y corte ante cuota o retiro", async () => {
  const root = await mkdtemp(join(tmpdir(), "delta-benchmark-"));
  const previous = process.env;
  process.env = { ...previous, STUDIO_CODEX_HOME_ROOT: root, STUDIO_PROVIDER_ACCOUNTS: "{}",
    STUDIO_CODEX_BINARY: resolve("pruebas/shorts/fake-benchmark.mjs") };
  try {
    const [base, plus] = benchmarkPlans(catalog, current, alternative);
    assert.deepEqual(plus.map(({ esfuerzo }) => esfuerzo), Array(3).fill(["medium", "medium", "high", "high"]).flat());
    const studio = "test";
    const home = join(root, studio);
    await mkdir(home);
    const signal = new AbortController().signal;
    const variants = [];
    for (const choices of [base, plus]) {
      const samples = await collectVariant(studio, choices, signal);
      variants.push(samples.map((sample, index) => ({ ...sample, rating: {
        accuracy: true, hook: index >= 2, coherence: index >= 1,
      } })));
    }
    const [first, second] = variants;
    const report = compareBenchmark(variants);
    console.log("Simulación", report.variants);
    assert.equal(report.selected?.tokens, 1800);
    assert.equal(report.variants[1].tokens, 2400);
    assert.ok(report.variants.every(({ ms }) => ms > 0));
    assert.throws(() => compareBenchmark([first.slice(1), second]));
    assert.equal(compareBenchmark([first.map((sample) => ({ ...sample, tokens: null })), second]).selected, null);
    first[3].rating.hook = false;
    assert.deepEqual(compareBenchmark(variants).selected?.complex, alternative);
    second[0].rating.accuracy = false;
    assert.equal(compareBenchmark(variants).selected, null);
    const broken = await collectVariant(studio, base.map((choice) => ({ ...choice, modelo: "gpt-broken" })), signal);
    assert.equal(compareBenchmark([broken, second]).variants[0].valid, 0);
    assert.equal(broken[0].tokens, 150);
    for (const [modelo, code] of [["gpt-quota", "CODEX_QUOTA"], ["gpt-retired", "CODEX_MODEL_UNAVAILABLE"]]) {
      await assert.rejects(collectVariant(studio, base.map((choice) => ({ ...choice, modelo })), signal), { code });
    }
    const calls = (await readFile(join(home, "calls"), "utf8")).trim().split("\n");
    assert.equal(calls.length, 38);
    for (const call of calls) {
      assert.match(call, /"--sandbox","read-only"/);
      assert.match(call, /web_search=.*disabled/);
      assert.doesNotMatch(call, /web_search=.*live/);
    }
  } finally {
    process.env = previous;
    await rm(root, { recursive: true, force: true });
  }
});
