import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import axios, { AxiosError } from "axios";
import sharp from "sharp";
import { imageOptions } from "@/server/domain/visual";
import { durationFor } from "@/server/domain/pcm";
import { generateImage } from "@/server/providers/openrouter";
import { openRouterSpeechVoices, synthesizeOpenRouterSpeech } from "@/server/providers/openrouter-speech";
import { apiErrorResponse } from "@/utils/handlers/apiError.handler";
import { speechVoices } from "@/server/services/speech-catalog.service";
import { defaultVoice } from "@/schemas/speech.schema";

const model = defaultVoice.modelo_openrouter;
const signal = new AbortController().signal;
const secret = "synthetic-private-key";
const authorize = async () => ({ Authorization: "Bearer " + secret, "X-Title": "QA" });
const input = { model, text: "Hola", voice: "sarah" };
const options = imageOptions({});
const request = { studio: "qa", prompt: "QA", options, aspect: "9:16", references: [], signal };
const endpoint = { provider_tag: "qa", supported_parameters: {
  input_references: { min: 0, max: 1 }, resolution: { values: ["1K"] }, aspect_ratio: { values: ["9:16"] },
} };
const images = { id: options.modelo_openrouter, endpoints: [endpoint], output_modalities: ["image"] };

function catalog(voices: string[], marks = ["word"], formats = ["mp3"]) {
  return { id: model, output_modalities: [{ type: "speech", supported_parameters: {
    voice: { type: "enum", values: voices }, response_format: { values: formats }, timestamp_granularities: { values: marks },
  } }] };
}

test("imagen y voz por OpenRouter con una solicitud por medio y PCM real", async context => {
  const png = await sharp({ create: { width: 9, height: 16, channels: 3, background: "white" } }).png().toBuffer();
  const audio = execFileSync("ffmpeg", ["-loglevel", "error", "-f", "lavfi", "-i", "sine=duration=1", "-f", "mp3", "pipe:1"], { windowsHide: true });
  context.mock.method(axios, "get", async (url: string) => {
    assert.equal(new URL(url).origin, "https://openrouter.ai");
    if (url.includes("/images/")) return { data: images };
    return { data: catalog(["sarah", "george"]) };
  });
  const posts = context.mock.method(axios, "post", async (url: string, body: unknown) => {
    assert.equal(new URL(url).origin, "https://openrouter.ai");
    assert.match(JSON.stringify(body), /"allow_fallbacks":false/);
    if (url.endsWith("/images")) return { data: { data: [{ b64_json: png.toString("base64") }] } };
    return { data: { audio: audio.toString("base64"), media_type: "audio/mpeg", words: [{ text: "Hola", start: 0, end: 0.8 }] } };
  });
  assert.deepEqual((await generateImage(request, authorize)).bytes, png);
  const result = await synthesizeOpenRouterSpeech("qa", input, signal, authorize);
  assert.ok(Math.abs(durationFor(result.pcm) - 1) < 0.1);
  assert.deepEqual(result.marks, [{ w: "Hola", s: 0, e: 0.8 }]);
  assert.equal(posts.mock.callCount(), 2);
});

test("catálogos vacíos, modalidad, modelo, formato, referencias, voz y marcas incompatibles no generan gasto", async context => {
  let response: unknown;
  context.mock.method(axios, "get", async () => ({ data: response }));
  const posts = context.mock.method(axios, "post", async () => assert.fail());
  for (response of [{}, catalog([]), catalog(["sarah"], []), catalog(["sarah"], ["word"], ["wav"]), catalog(["george"]), { ...catalog(["sarah"]), id: "incompatible" }]) {
    await assert.rejects(synthesizeOpenRouterSpeech("qa", input, signal, authorize), { code: /^OPENROUTER_/ });
  }
  for (response of [{}, { ...images, endpoints: [] }, { ...images, output_modalities: ["text"] }, { ...images, id: "incompatible" }]) {
    await assert.rejects(generateImage(request, authorize), { code: /^OPENROUTER_/ });
  }
  response = images;
  await assert.rejects(generateImage({ ...request, references: [Buffer.alloc(1), Buffer.alloc(1)] }, authorize), { code: "OPENROUTER_IMAGE_CAPABILITY" });
  assert.equal(posts.mock.callCount(), 0);
});

test("401, 429 y timeout se comunican sin filtrar la clave ni reintentar", async context => {
  process.env.STUDIO_PROVIDER_MODE = "live";
  let failure: unknown;
  const calls = context.mock.method(axios, "get", async () => { throw failure; });
  for (const [status, code] of [[401, "OPENROUTER_AUTH"], [429, "OPENROUTER_RATE_LIMIT"], [0, "OPENROUTER_TIMEOUT"]] as const) {
    failure = Object.assign(new AxiosError(secret, "ETIMEDOUT"), { response: { status } });
    await assert.rejects(openRouterSpeechVoices(model), { code });
    await assert.rejects(generateImage(request, authorize), { code });
    const result = await speechVoices(model).catch(apiErrorResponse);
    assert.ok(result instanceof Response);
    const body = await result.text();
    assert.ok(body.includes(code) && !body.includes(secret));
  }
  assert.equal(calls.mock.callCount(), 9);
});

test("v4 Turbo y v4 comparan la misma frase en español sin acelerar en origen ni perder cifras sin marcas", async context => {
  const text = "A las 12:30, llegaron 25 personas. ¿La última?";
  const audio = execFileSync("ffmpeg", ["-loglevel", "error", "-f", "lavfi", "-i", "sine=duration=4", "-f", "mp3", "pipe:1"], { windowsHide: true });
  for (const id of [model, "elevenlabs/eleven-v4"] as const) {
    const get = context.mock.method(axios, "get", async () => ({ data: { ...catalog([defaultVoice.voz_openrouter]), id } }));
    const post = context.mock.method(axios, "post", async (_url: string, body: Record<string, unknown>) => {
      assert.equal(body.model, id);
      assert.equal(body.input, text);
      assert.equal(body.voice, defaultVoice.voz_openrouter);
      assert.match(JSON.stringify(body.provider), /"language_code":"es"/);
      assert.equal(body.speed, undefined);
      return { data: { audio: audio.toString("base64"), media_type: "audio/mpeg" } };
    });
    const take = await synthesizeOpenRouterSpeech("qa", { model: id, text, voice: defaultVoice.voz_openrouter }, signal, authorize);
    assert.equal(post.mock.callCount(), 1);
    assert.equal(take.estimated, true);
    assert.equal(take.marks.map(mark => mark.w).join(" "), text);
    assert.equal(take.marks.at(-1)?.e, durationFor(take.pcm));
    get.mock.restore();
    post.mock.restore();
  }
});
