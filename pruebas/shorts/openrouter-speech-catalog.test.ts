import assert from "node:assert/strict";
import { test } from "node:test";
import { openRouterSpeechVoices, synthesizeOpenRouterSpeech } from "@/server/providers/openrouter-speech";

function catalog(voices: string[], marks = ["word"]) {
  return new Response(JSON.stringify({ id: "elevenlabs/eleven-v4-turbo", output_modalities: [{ type: "speech", supported_parameters: {
    voice: { type: "enum", values: voices }, response_format: { values: ["mp3"] }, timestamp_granularities: { values: marks },
  } }] }), { status: 200 });
}

test("Turbo acredita Sarah y George sin hacer síntesis", async () => {
  const previous = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; return catalog(["sarah", "george"]); };
  try {
    assert.deepEqual(await openRouterSpeechVoices("elevenlabs/eleven-v4-turbo"), ["sarah", "george"]);
    assert.equal(calls, 1);
  } finally { globalThis.fetch = previous; }
});

test("rechaza un modelo sin marcas y una voz ajena antes de pedir audio", async () => {
  const previous = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; return calls === 1 ? catalog(["sarah"], []) : catalog(["sarah"]); };
  try {
    await assert.rejects(openRouterSpeechVoices("elevenlabs/eleven-v4-turbo"), (error: unknown) => Boolean(error && typeof error === "object" && "code" in error && error.code === "OPENROUTER_SPEECH_CAPABILITY"));
    await assert.rejects(synthesizeOpenRouterSpeech("qa", { model: "elevenlabs/eleven-v4-turbo", voice: "george", text: "Prueba" }, AbortSignal.timeout(1000)), (error: unknown) => Boolean(error && typeof error === "object" && "code" in error && error.code === "OPENROUTER_VOICE_UNAVAILABLE"));
    assert.equal(calls, 2);
  } finally { globalThis.fetch = previous; }
});
