import assert from "node:assert/strict";
import { test } from "node:test";
import sharp from "sharp";
import { fixtureAutomaticStory } from "@/server/pipeline/automatic-short";
import { cartoonSvg } from "@/lib/cartoon-scene";
import { automaticShortResponse, automaticShortProviderResponse, cartoonAnimation } from "@/schemas/automatic-short.schema";
import { verifySceneMotion } from "@/server/pipeline/motion-render";

function sceneFor(idea: string) {
  const story = fixtureAutomaticStory(idea);
  return { story, scene: cartoonAnimation.parse({ ...story.direccion.escenas[1], personajes: story.direccion.personajes }) };
}

test("dos ideas producen locación, utilería, foco y fotogramas distintos", async () => {
  const barber = sceneFor("Dos clientes reservaron el mismo turno en una barbería");
  const workshop = sceneFor("Una técnica encuentra el número de serie de un teléfono en el taller");
  assert.equal(barber.scene.direccion?.camara.movimiento, "fija");
  assert.equal(workshop.scene.direccion?.camara.movimiento, "acercar");
  assert.notDeepEqual(barber.scene.direccion?.escenografia, workshop.scene.direccion?.escenografia);
  const open = cartoonSvg(barber.scene, 3);
  const reveal = cartoonSvg(workshop.scene, 3);
  assert.match(open, /data-camera="fija"/);
  assert.equal(cartoonSvg(barber.scene,.4).match(/data-zoom="([^"]+)"/)?.[1],open.match(/data-zoom="([^"]+)"/)?.[1]);
  assert.match(reveal, /data-camera="acercar" data-zoom="1\.240"/);
  assert.match(reveal, /data-object="telefono"/);
  const [a, b] = await Promise.all([sharp(Buffer.from(open)).raw().toBuffer(), sharp(Buffer.from(reveal)).raw().toBuffer()]);
  let different = 0;
  for (let i = 0; i < a.length; i += 4) if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) different++;
  assert.ok(different > 100_000, String(different));
  assert.equal((await verifySceneMotion(barber.scene, "local")).camera, "fija");
  assert.equal((await verifySceneMotion(workshop.scene, "local")).camera, "acercar");
  assert.notEqual(cartoonSvg(workshop.scene, .4).match(/data-zoom="([^"]+)"/)?.[1], reveal.match(/data-zoom="([^"]+)"/)?.[1]);
});

test("la cámara no suplanta la acción ni rompe escenas previas", async () => {
  const { story, scene } = sceneFor("Dos clientes reservaron el mismo turno en una barbería");
  const still = cartoonAnimation.parse({ ...scene, direccion: { ...scene.direccion!, camara: { ...scene.direccion!.camara, movimiento: "fija", intensidad: 0 as const } } });
  assert.ok((await verifySceneMotion(still, "local")).changedPixels > 1500);
  const historical = cartoonAnimation.parse({ ...story.direccion.escenas[0], direccion: undefined, personajes: story.direccion.personajes });
  assert.match(cartoonSvg(historical, 2), /data-camera="fija"/);
  const invalid = structuredClone(story);
  invalid.direccion.escenas[0].direccion.camara.foco = "P999";
  assert.equal(automaticShortResponse.safeParse(invalid).success, false);
});

test("un personaje que entra por el borde no se confunde con el fondo", async () => {
  const story = fixtureAutomaticStory("Dos clientes muestran sus reservas en una barbería");
  const opening = cartoonAnimation.parse({
    ...story.direccion.escenas[0],
    personajes: story.direccion.personajes,
    elenco: [
      { ...story.direccion.escenas[0].elenco[1], lado: "izquierda", entrada: "izquierda" },
      ...story.direccion.escenas[0].elenco,
    ],
  });
  const first = await sharp(Buffer.from(cartoonSvg(opening, 0.2, 540, 960, false))).raw().toBuffer();
  const last = await sharp(Buffer.from(cartoonSvg(opening, 3.9, 540, 960, false))).raw().toBuffer();
  let edgeChanged = 0;
  for (let y = 301; y < 550; y++) for (let x = 0; x < 20; x++) {
    const offset = (y * 540 + x) * 4;
    if (first.subarray(offset, offset + 3).some((value, channel) => Math.abs(value - last[offset + channel]) > 10)) edgeChanged++;
  }
  assert.ok(edgeChanged > 0, "el actor cruza la banda que antes se suponía fondo");
  const motion = await verifySceneMotion(opening, "local");
  assert.equal(motion.fixedBackground, true);
  assert.ok(motion.changedPixels > 1500);
});

test("el formato de Codex requiere el móvil y admite null cuando no se usa", async () => {
  const { shortPlanResponseSchema } = await import("../../src/schemas/short.schema");
  const schema = shortPlanResponseSchema(automaticShortProviderResponse);
  function checkRequired(value: unknown, path: string): void {
    if (!value || typeof value !== "object") return;
    const node = value as { properties?: Record<string, unknown>; required?: string[] };
    if (node.properties) assert.deepEqual([...(node.required ?? [])].sort(), Object.keys(node.properties).sort(), path);
    for (const [key, child] of Object.entries(value)) checkRequired(child, `${path}.${key}`);
  }
  checkRequired(schema, "respuesta");
  const sample = fixtureAutomaticStory("Dos clientes reservaron el mismo turno en una barbería");
  assert.equal(sample.direccion.escenas[0].elenco[0].movil, null);
  assert.equal(sample.direccion.escenas[0].elenco[1].movil, "10:30");
  const legacy = structuredClone(sample) as { direccion: { escenas: { elenco: { movil?: string | null }[] }[] } };
  delete legacy.direccion.escenas[0].elenco[0].movil;
  assert.equal(automaticShortResponse.safeParse(legacy).success, false);
  assert.equal(cartoonAnimation.safeParse({ ...legacy.direccion.escenas[0], personajes: sample.direccion.personajes }).success, true);
});
