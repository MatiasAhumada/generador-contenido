import assert from "node:assert/strict";
import { test } from "node:test";
import { presentOpenRouterVoices } from "@/server/domain/openrouter-voice";
import { shortRequestSchema } from "@/schemas/short.schema";

test("solo agrupa voces con clasificación verificada y conserva IDs del catálogo", () => {
  assert.deepEqual(presentOpenRouterVoices(["sarah", "george", "voice_unknown"]), [
    { id: "sarah", nombre: "Sarah", grupo: "Femeninas" },
    { id: "george", nombre: "George", grupo: "Masculinas" },
    { id: "voice_unknown", nombre: "Voice Unknown", grupo: "Otras" },
  ]);
});

test("un short nuevo conserva la elección manual de George sin cambiar Turbo", () => {
  const request = shortRequestSchema.parse({
    idea: "Dos clientes llegan al mismo turno y el barbero descubre la reserva repetida.",
    duracion: 30, estilo: "comic", flujo_idea_v2: true,
    voz: { proveedor: "openrouter", modelo: "elevenlabs/eleven-v4-turbo", id: "george", modo: "manual" },
  });
  assert.deepEqual(request.voz, { proveedor: "openrouter", modelo: "elevenlabs/eleven-v4-turbo", id: "george", modo: "manual" });
});
