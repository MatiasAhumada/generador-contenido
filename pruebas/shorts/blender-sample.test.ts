import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { resolve } from "node:path";
import test from "node:test";
import { blenderPilot, impactPlan } from "@/server/domain/impact-plan";
import { localAdapters } from "@/server/domain/local-animation";
import { renderBlenderSample } from "@/server/pipeline/blender/sample";

const plan = { style: "render-3d", scene: "amber", duration: 57 };

test("solo acepta la escena cerrada con impactos y duración local", () => {
  for (const patch of [{ scene: "../scene" }, { script: "x" }, { style: "premium" }, { duration: 54 }, { duration: 60 }]) {
    assert.throws(() => impactPlan({ ...plan, ...patch }));
  }
  for (const duration of [55, 59]) {
    const { impacts } = impactPlan({ ...plan, duration });
    assert.equal(impacts.length, duration * blenderPilot.fps);
    assert.equal(Math.max(...impacts), 1);
    assert.equal(Math.min(...impacts), 0);
  }
});

test("sin Blender no cambia el registro ni deriva a premium", async () => {
  const before = JSON.stringify(localAdapters);
  const root = process.cwd();
  await mkdir(blenderPilot.root, { recursive: true });
  const empty = await mkdtemp(resolve(".local", "missing-"));
  try {
    process.chdir(empty);
    const result = await renderBlenderSample(plan, new AbortController().signal);
    assert.equal(result.status, "missing");
    assert.equal(result.style, "render-3d");
    assert.equal(JSON.stringify(localAdapters), before);
  } finally {
    process.chdir(root);
    await rm(empty, { recursive: true, force: true });
  }
});

test("Dexter interrumpe por plazo y cancelación y evalúa la capacidad real", {
  skip: !process.env.DELTA_BLENDER_TEST,
}, async () => {
  const controller = new AbortController();
  const expired = await renderBlenderSample(plan, controller.signal, 2000);
  assert.equal(expired.status, "timeout");
  const timer = setTimeout(() => controller.abort(), 2000);
  const cancelled = await renderBlenderSample(plan, controller.signal);
  clearTimeout(timer);
  assert.equal(cancelled.status, "cancelled");
  const result = await renderBlenderSample(plan, new AbortController().signal);
  console.log({ ...result, frames: result.frames.length });
  if (result.status === "memory") {
    assert.ok(result.peakBytes > blenderPilot.memoryBytes);
    assert.ok(!localAdapters["render-3d"].enabled);
    return;
  }
  assert.equal(result.status, "ready");
  assert.equal(result.frames.length, plan.duration * blenderPilot.fps);
  assert.ok(new Set(result.frames).size > result.frames.length / 2);
  assert.ok(result.peakBytes <= blenderPilot.memoryBytes);
});
