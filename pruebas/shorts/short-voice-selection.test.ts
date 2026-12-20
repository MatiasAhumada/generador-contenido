import assert from "node:assert/strict";
import { test } from "node:test";
import { selectShortVoice } from "@/server/services/short.service";

const catalog = [
  { id: "micaela-catalog-id", nombre: "Micaela", idioma: "es", nativa: true },
  { id: "felipe-catalog-id", nombre: "Felipe", idioma: "es", nativa: true },
  { id: "clone-catalog-id", nombre: "Mi clon", idioma: "", nativa: false },
];

test("Micaela es la voz automática de shorts nuevos, sin depender de la idea", () => {
  const first = selectShortVoice(catalog);
  const second = selectShortVoice([...catalog].reverse(), { modo: "automatica" });
  assert.deepEqual(first, { voz_id: catalog[0].id, voz_nombre: "Micaela", modo: "automatica" });
  assert.deepEqual(second, first);
});

test("la elección manual y la ausencia de Micaela son explícitas", () => {
  assert.deepEqual(selectShortVoice(catalog, { modo: "manual", id: catalog[1].id }),
    { voz_id: catalog[1].id, voz_nombre: "Felipe", modo: "manual" });
  assert.deepEqual(selectShortVoice(catalog, { modo: "manual", id: catalog[2].id }),
    { voz_id: catalog[2].id, voz_nombre: "Mi clon", modo: "manual" });
  assert.throws(() => selectShortVoice(catalog.slice(1)), (error: unknown) =>
    Boolean(error && typeof error === "object" && "code" in error && error.code === "CARTESIA_MICAELA_UNAVAILABLE"));
  assert.throws(() => selectShortVoice(catalog, { modo: "manual", id: "voz-ausente" }), (error: unknown) =>
    Boolean(error && typeof error === "object" && "code" in error && error.code === "CARTESIA_VOICE_UNAVAILABLE"));
});
