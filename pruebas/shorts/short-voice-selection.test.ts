import assert from "node:assert/strict";
import { test } from "node:test";
import { selectAutomaticVoice } from "@/server/services/short.service";
import { voiceOptions } from "@/server/pipeline/text";
import { shortRequestSchema } from "@/schemas/short.schema";

test("nuevas voces de OpenRouter y lectura histórica sin sustitución", async () => {
  process.env.STUDIO_PROVIDER_MODE = "fixture";
  assert.equal(voiceOptions.parse({}).proveedor, "openrouter");
  assert.equal(voiceOptions.parse({ modelo: "sonic-3.5" }).proveedor, "cartesia");
  assert.equal(voiceOptions.parse({ proveedor: "cartesia" }).proveedor, "cartesia");
  assert.equal((await selectAutomaticVoice()).voz_openrouter, "sarah");
  assert.equal((await selectAutomaticVoice({ modo: "manual", id: "george" })).voz_openrouter, "george");
  await assert.rejects(selectAutomaticVoice({ modo: "manual", id: "ausente" }), { code: "OPENROUTER_VOICE_UNAVAILABLE" });
  assert.ok(!shortRequestSchema.shape.voz.safeParse({ modo: "automatica", proveedor: "cartesia" }).success);
});
