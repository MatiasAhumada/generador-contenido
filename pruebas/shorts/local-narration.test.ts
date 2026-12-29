import { z } from "zod";
import assert from "node:assert/strict";
import { test } from "node:test";
import { alignWords, requireLocalTiming } from "@/server/domain/narration";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { assembleVoice, wavPcm, type AudioPart } from "@/server/pipeline/audio";
import { durationFor, SAMPLE_RATE } from "@/server/domain/pcm";
import { readBlob } from "@/server/storage/media";
import { voiceOptions } from "@/server/pipeline/text";
import { sceneWords } from "@/server/pipeline/editorial-timeline";
import { captionEnd } from "@/server/pipeline/visual-plan";

function take(end: number) {
  return {
    estimadas: false, simulado: false, duracion: end,
    bloques: [{ texto: "¡Mirá!", t_in: 0, t_out: 2 }, { texto: "25", t_in: 2, t_out: end - .35 }],
    palabras: [{ w: "¡Mirá!", s: .1, e: 1.98 }, { w: "25", s: 2.2, e: end - .35 }],
  };
}

test("palabras visibles, voseo y número pronunciado con índice estable al regrabar", () => {
  const marks = [{ w: "mirá", s: .1, e: .5 }, { w: "treinta", s: .6, e: .9 },
    { w: "y", s: 1, e: 1.1 }, { w: "dos", s: 1.2, e: 1.5 }];
  const first = alignWords(["¡Mirá!", "32"], marks, 4);
  assert.deepEqual(first[1], { indice: 5, visible: "32", hablado: "treinta y dos", w: "32", s: .6, e: 1.5 });
  const replacement = alignWords(["¡Mirá!", "32"], marks.map(mark => ({ ...mark, e: mark.e + .05 })), 4);
  assert.equal(replacement[1].indice, first[1].indice);
  assert.equal(replacement[1].e, 1.55);
  assert.deepEqual(alignWords(["¡Mirá!", "33"], marks, 4), []);
  assert.equal(alignWords(["25"], [{ w: "veinticinco", s: 1, e: 2 }], 0)[0].visible, "25");
});

test("cierre medido inclusivo, sin completar con silencio ni aceptar tiempos simulados", () => {
  for (const seconds of [55, 57, 59]) requireLocalTiming(take(seconds));
  for (const seconds of [54.999, 59.001]) assert.throws(() => requireLocalTiming(take(seconds)));
  const audio = take(57);
  for (const patch of [{ estimadas: true }, { estimadas: undefined }, { simulado: true },
    { palabras: audio.palabras.slice(1) }, { duracion: 56.9 }, { duracion: 60 }]) {
    assert.throws(() => requireLocalTiming({ ...audio, ...patch }));
  }
  assert.throws(() => requireLocalTiming({ ...take(53), duracion: 57 }));
  assert.equal(captionEnd([{ w: "¡Mirá!", s: 1.98, e: 2 }], 2), 2);
});

test("la regrabación desplaza el gesto y el subtítulo juntos sin acelerar la sección guardada", async t => {
  const root = await mkdtemp(join(tmpdir(), "delta-narration-"));
  const previous = process.env.STUDIO_MEDIA_ROOT;
  process.env.STUDIO_MEDIA_ROOT = root;
  t.after(async () => {
    if (previous) process.env.STUDIO_MEDIA_ROOT = previous;
    else delete process.env.STUDIO_MEDIA_ROOT;
    await rm(root, { recursive: true, force: true });
  });
  const blocks = [{ id: "B001", texto: "¡Mirá!" }, { id: "B002", texto: "25" }];
  const saved: AudioPart = { id: "SB002", blocks: ["B002"], pcm: Buffer.alloc(54 * SAMPLE_RATE * 2),
    directed: true, playbackRate: 1.25, marks: [{ w: "veinticinco", s: .2, e: 54 }], estimated: false };
  for (const seconds of [1, 2]) {
    const hook: AudioPart = { id: "SB001", blocks: ["B001"], pcm: Buffer.alloc(seconds * SAMPLE_RATE * 2),
      directed: true, playbackRate: 1.25, marks: [{ w: "Mirá", s: .1, e: seconds }], estimated: false };
    const result = await assembleVoice(blocks, [hook, saved], {
      claim: { id: "test", studioId: "test", leaseId: "test" }, projectId: "test",
      fixture: false, local: true, signal: new AbortController().signal, voice: voiceOptions.parse({}),
      update: async () => {}, rate: null, flexibleDuration: true, slotSeconds: 28.5,
    });
    requireLocalTiming(result.outputs);
    const words = result.files.find(file => file.name === "palabras.json");
    const audio = result.files.find(file => file.name === "narracion.wav");
    assert.ok(words && audio);
    const duration = durationFor(wavPcm(await readBlob(audio.checksum)));
    assert.equal(duration, seconds + 54.35);
    const records = z.array(z.object({
      indice: z.number().int(), w: z.string(), s: z.number(), e: z.number(),
      hablado: z.string(), visible: z.string(), inicio: z.number(), fin: z.number(),
    })).parse(JSON.parse((await readBlob(words.checksum)).toString("utf8")));
    const { gesto, marks } = sceneWords(records, seconds, duration);
    assert.ok(gesto);
    assert.deepEqual(gesto, { indice: 1, w: "25", s: seconds + .2, e: seconds + 54 });
    assert.equal(captionEnd(marks, duration), seconds + 54);
    assert.equal(records[1].hablado, "veinticinco");
    assert.equal(records[1].inicio, gesto.s);
  }
});
