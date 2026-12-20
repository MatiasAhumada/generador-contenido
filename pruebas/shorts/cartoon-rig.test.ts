import assert from "node:assert/strict";
import { test } from "node:test";
import { fixtureAutomaticStory } from "@/server/pipeline/automatic-short";
import { cartoonSvg } from "@/lib/cartoon-scene";
import { cartoonAnimation } from "@/schemas/automatic-short.schema";

test("cada personaje tiene dos brazos anclados y el móvil sigue la mano", () => {
  const direction = fixtureAutomaticStory("Dos clientes reservaron el mismo turno en la barbería").direccion;
  const scene = cartoonAnimation.parse({ ...direction.escenas[0], personajes: direction.personajes });
  const neutral = cartoonSvg(scene, 0);
  const gesture = cartoonSvg(scene, 3);
  for (const frame of [neutral, gesture]) {
    assert.equal((frame.match(/data-character=/g) ?? []).length, 3);
    assert.equal((frame.match(/data-arm="left"/g) ?? []).length, 3);
    assert.equal((frame.match(/data-arm="right"/g) ?? []).length, 3);
    assert.equal((frame.match(/data-prop="movil"/g) ?? []).length, 2);
    assert.equal((frame.match(/10:30/g) ?? []).length, 2);
    assert.equal((frame.match(/M-34 -44 Q/g) ?? []).length, 0);
  }
  const phonePositions = (svg: string) => [...svg.matchAll(/data-prop="movil" transform="([^"]+)"/g)].map(match => match[1]);
  assert.notDeepEqual(phonePositions(neutral), phonePositions(gesture));
  assert.ok(gesture.includes('data-arm="right"><path d="M37 -43'));
});
