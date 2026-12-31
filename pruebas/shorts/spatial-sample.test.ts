import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { test } from "node:test";
import { build } from "esbuild";
import sharp from "sharp";
import type { SpatialCapture } from "@/interfaces/spatial.interface";
import { island } from "@/constants/island.constant";
import { parseSpatialPlan, projectIsland } from "@/server/domain/spatial-plan";
import { alignWords } from "@/server/domain/narration";
import { launchThreeBrowser } from "@/server/pipeline/three-render";

declare const Spatial: { spatialCapture(input: unknown): SpatialCapture };

const [{ visible, s, e }] = alignWords(["¡Ahora!"], [{ w: "ahora", s: 28, e: 29 }], 0);
const timing = { duration: 57, cue: { visible, s, e } };
const map = { style: "mapas", source: island.source, projection: island.projection,
  route: [[-22, 64.2], [-19, 64.8], [-16, 65.4]] };
const variants = [
  { style: "lowpoly", pixel: 4, fog: .04 },
  { style: "minecraft", height: 8 },
  map,
  { style: "despiece", parts: ["Base", "Aro", "Rotor", "Eje", "Disco", "Tapa"] },
];

test("contratos de captura, procedencia y proyección", () => {
  assert.deepEqual(projectIsland(island.center), [0, 0]);
  assert.ok(Math.abs(projectIsland([-18, 66])[0] - .65506) < .0001);
  assert.equal(projectIsland([-18, 66])[1], 1.55);
  for (const variant of variants) {
    for (const duration of [55, 59]) parseSpatialPlan({ ...timing, ...variant, duration });
    for (const invalid of [{ duration: 54 }, { duration: 60 }, { cue: { visible, s: 56, e: 58 } },
      { cue: { visible, s, e: s } }, { url: "remote" }]) {
      assert.throws(() => parseSpatialPlan({ ...timing, ...variant, ...invalid }));
    }
  }
  for (const invalid of [{ ...map, source: "externo" }, { ...map, projection: "mercator" },
    { ...map, route: [[0, 0], [-19, 65]] }, { ...map, route: [[-19, 65]] },
    { ...map, route: [[-19, 65], [-19, 65]] }, { style: "despiece", parts: [] },
    { ...variants[0], fog: .9 }, { ...variants[0], pixel: 0 }, { ...variants[1], height: 90 }]) {
    assert.throws(() => parseSpatialPlan({ ...timing, ...invalid }));
  }
});

async function checkFrame(png: string) {
  const pixels = await sharp(Buffer.from(png, "base64")).removeAlpha().raw().toBuffer();
  let ink = 0;
  for (let offset = 0; offset < pixels.length; offset += 3) {
    if (pixels[offset] === pixels[0] && pixels[offset + 1] === pixels[1] && pixels[offset + 2] === pixels[2]) continue;
    const column = offset / 3 % 540;
    const row = Math.floor(offset / 1620);
    assert.ok(column >= 20 && column < 520 && row >= 20 && row < 920);
    if (row < 760) ink++;
  }
  assert.ok(ink > 5000);
  return pixels.subarray(0, 760 * 1620);
}

test("capturas Three.js locales", async suite => {
  const bundle = await build({ entryPoints: ["src/lib/spatial-capture.ts"], bundle: true, write: false,
    format: "iife", globalName: "Spatial", platform: "browser" });
  const browser = await launchThreeBrowser();
  try {
    await mkdir(".local/graphics", { recursive: true });
    for (const variant of variants) {
      await suite.test(variant.style + " · 57 s", async () => {
        const page = await browser.newPage();
        const errors: string[] = [];
        page.on("pageerror", error => errors.push(String(error)));
        page.on("request", request => errors.push(request.url()));
        try {
          await page.setOfflineMode(true);
          await page.addScriptTag({ content: bundle.outputFiles[0].text });
          const plan = parseSpatialPlan({ ...timing, ...variant });
          const result = await page.evaluate(input => {
            const scene = Spatial.spatialCapture(input);
            const frames = [0, 14, 27.99, 28.5, 29, 43, 57].map(time => scene.capture(time));
            const after = scene.dispose();
            const control = Spatial.spatialCapture({ ...input, cue: { ...input.cue, s: 30, e: 31 } });
            const still = control.capture(28.5);
            return { frames, after, still, released: control.dispose() };
          }, plan);
          const peak = result.frames[3];
          for (const frame of result.frames) {
            await checkFrame(frame.png);
            assert.ok(frame.triangles > 0 && frame.triangles <= 4096);
            assert.deepEqual(frame.memory, peak.memory);
          }
          const action = await checkFrame(peak.png);
          const idle = await checkFrame(result.still.png);
          assert.ok(action.filter((channel, index) => Math.abs(channel - idle[index]) > 20).length > 300);
          assert.ok(peak.memory.geometries > 0);
          assert.deepEqual(result.after, { geometries: 0, textures: 0 });
          assert.deepEqual(result.released, result.after);
          if (plan.style === "lowpoly") assert.equal(peak.resolution, 135);
          const lightingTextures = 1;
          const voxelTextures = Number(plan.style === "minecraft");
          assert.equal(peak.memory.textures, lightingTextures + voxelTextures);
          if (plan.style === "despiece") {
            assert.deepEqual(result.frames[2].labels, []);
            assert.deepEqual(result.frames[4].labels, plan.parts);
          }
          assert.deepEqual(errors, []);
          await writeFile(".local/graphics/" + variant.style + ".png", Buffer.from(peak.png, "base64"));
        } finally { await page.close(); }
      });
    }
  } finally { await browser.close(); }
});
