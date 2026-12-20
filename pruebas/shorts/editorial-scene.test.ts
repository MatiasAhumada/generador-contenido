import assert from "node:assert/strict";
import { test } from "node:test";
import { fixtureAutomaticStory } from "@/server/pipeline/automatic-short";
import { cartoonAnimation } from "@/schemas/automatic-short.schema";
import { cartoonSvg } from "@/lib/cartoon-scene";
import { verifySceneMotion } from "@/server/pipeline/motion-render";

test("la viñeta editorial usa dos móviles en primer plano y reacción independiente", async () => {
  const direction = fixtureAutomaticStory("En una barbería, dos clientes muestran reservas para las 10:30").direccion;
  const scene = cartoonAnimation.parse({ ...direction.escenas[0], personajes: direction.personajes, arte: "editorial" });
  const a = cartoonSvg(scene, .2, 540, 960, false);
  const b = cartoonSvg(scene, 2.8, 540, 960, false);
  assert.equal((a.match(/data-prop="movil"/g) ?? []).length, 2);
  assert.equal((a.match(/10:30/g) ?? []).length, 2);
  assert.equal((a.match(/data-pose="rostro"/g) ?? []).length, 1);
  assert.ok(a.includes('data-layer="primer-plano"'));
  assert.notEqual(a, b);
  const check = await verifySceneMotion(scene, "local");
  assert.equal(check.fixedBackground, true);
  assert.ok(check.changedPixels > 1500);
  const old = cartoonSvg(cartoonAnimation.parse({ ...direction.escenas[0], personajes: direction.personajes }), .2);
  assert.equal(old.includes('data-pose="rostro"'), false);
});
