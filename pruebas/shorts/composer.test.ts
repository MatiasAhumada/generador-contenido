import { fixtureVoice } from "@/server/domain/pcm";
import { voiceOptions } from "@/server/pipeline/text";
import assert from "node:assert/strict";
import test from "node:test";
import { animationStyles } from "@/constants/animation.constant";
import { defaultVoice } from "@/schemas/speech.schema";
import { composerEstimate, composerTarget } from "@/schemas/composer.schema";
import { estimateCreation } from "@/server/services/composer.service";

test("cotiza voz local y suma solo las imágenes elegidas en premium", async () => {
  process.env.STUDIO_PROVIDER_MODE = "fixture";
  process.env.STUDIO_OPENROUTER_FEE_BPS = "0";
  const modelo = defaultVoice.modelo_openrouter;
  async function estimate(input: unknown) {
    return composerEstimate.parse(await estimateCreation("fixture", composerTarget.parse(input), new AbortController().signal));
  }
  for (const estilo of animationStyles) {
    const quote = await estimate({ modalidad: "local", modelo, estilo });
    assert.ok(!quote.disponible && quote.simulado && Number(quote.total) > 0);
    assert.deepEqual(quote.rates, []);
  }
  const premium = { modalidad: "premium", modelo };
  const four = await estimate({ ...premium, bases: 4 });
  const six = await estimate({ ...premium, bases: 6 });
  assert.ok(four.disponible && six.disponible);
  assert.equal((Number(six.total) - Number(four.total)).toFixed(3), "0.036");
  assert.ok(!composerTarget.safeParse({ ...premium, bases: 5 }).success);
  assert.ok(!composerTarget.safeParse({ modalidad: "local", modelo, estilo: "cartoon", bases: 6 }).success);
});

test("la señal opcional de QA conserva duración y marcas estimadas", async () => {
  const voice = voiceOptions.parse({});
  const sample = () => fixtureVoice("Prueba de sonido", voice, new AbortController().signal);
  process.env.STUDIO_FIXTURE_AUDIO = "silence";
  const quiet = await sample();
  process.env.STUDIO_FIXTURE_AUDIO = "pulse";
  const audible = await sample();
  assert.ok(!quiet.pcm.some(Boolean));
  assert.ok(audible.pcm.some(Boolean) && audible.estimated);
  assert.equal(audible.pcm.length, quiet.pcm.length);
  assert.deepEqual(audible.marks, quiet.marks);
});
