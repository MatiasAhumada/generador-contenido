import assert from "node:assert/strict";
import { test } from "node:test";
import { cartoonAnimation } from "@/schemas/automatic-short.schema";
import { fixtureAutomaticStory } from "@/server/pipeline/automatic-short";
import { automaticVoiceBeat } from "@/server/pipeline/automatic-voice";

test("la dirección 3D conserva reparto, cámara y actuación sin código ejecutable", () => {
  const story = fixtureAutomaticStory("Una persona compra el último alfajor y otra ve la caja vacía");
  const first = cartoonAnimation.parse({ ...story.direccion.escenas[0], personajes: story.direccion.personajes, motor: "three" });
  const second = cartoonAnimation.parse({ ...story.direccion.escenas[1], personajes: story.direccion.personajes, motor: "three" });
  assert.equal(first.motor, "three");
  assert.equal(second.direccion?.camara.movimiento, "fija");
  assert.notEqual(first.accion, second.accion);
  assert.equal(cartoonAnimation.safeParse({ ...first, motor: "javascript" }).success, false);
  assert.equal(cartoonAnimation.safeParse({ ...first, elenco: [{ ...first.elenco[0], gesto: "eval" }] }).success, false);
});

test("la intención y las pausas se separan del texto sintetizado", () => {
  const story = fixtureAutomaticStory("Dos clientes reservan el mismo turno en la barbería");
  const scene = cartoonAnimation.parse({ ...story.direccion.escenas[0], personajes: story.direccion.personajes });
  const beat = automaticVoiceBeat("¿Cómo? Los dos a las diez y media.", scene);
  assert.equal(beat.intencion, "sorpresa");
  assert.equal(beat.frases.map(phrase => phrase.texto).join(" "), "¿Cómo? Los dos a las diez y media.");
  assert.ok(beat.frases[0].pausa_despues > 0);
  assert.equal(beat.ritmo, 1);
  const relieved = automaticVoiceBeat("Ya está. Encontramos una salida.", { ...scene, elenco: scene.elenco.map(actor => ({ ...actor, gesto: "sonreir" })) });
  assert.equal(relieved.intencion, "alivio");
  assert.ok(relieved.pausa_despues > beat.pausa_despues);
  assert.equal(relieved.frases.map(phrase => phrase.texto).join(" "), "Ya está. Encontramos una salida.");
});
