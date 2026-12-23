import { storyStyleOf, stampStory, dynamicStoryInstruction } from "@/server/pipeline/story-style";
import { fixtureHybridDirection } from "@/schemas/hybrid.schema";
import { shortRequestSchema } from "@/schemas/short.schema";
import { normalizeShortMetadata } from "@/server/pipeline/short-metadata";
import type { StageContext } from "@/server/pipeline/context";
import { codexFailure } from "@/server/providers/codex-failure";
import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dynamicHybridResponse, dynamicCastHybridResponse, dynamicDirectionOutput, dynamicCastDirectionOutput, castHybridResponse, castDirectionOutput } from "@/schemas/hybrid.schema";
import { shortPlanResponseSchema } from "@/schemas/short.schema";
import { fixtureShortPlan, validateShortPlan } from "@/server/domain/short";
import { quoteVideo, HYBRID_VIDEO_MODEL } from "@/server/providers/openrouter-video";
import { allocateShortSeconds } from "@/server/pipeline/short-audio";
import { assembleVoice, wavPcm, type AudioPart } from "@/server/pipeline/audio";
import { voiceOptions } from "@/server/pipeline/text";
import { readBlob } from "@/server/storage/media";
import { durationFor, SAMPLE_RATE } from "@/server/domain/pcm";

test("schema de Codex: sin metadatos internos opcionales, objetos estrictos y todas sus propiedades requeridas", () => {
  for (const schema of [castDirectionOutput, castHybridResponse, dynamicDirectionOutput, dynamicCastDirectionOutput, dynamicHybridResponse, dynamicCastHybridResponse]) {
    const result = shortPlanResponseSchema(schema);
    function check(value: unknown) {
      if (!value || typeof value !== "object") return;
      const row = value as Record<string, unknown>;
      if (row.type === "object") { assert.equal(row.additionalProperties, false); assert.deepEqual(new Set(row.required as string[]), new Set(Object.keys(row.properties as object))); assert.ok(!Object.hasOwn(row.properties as object, "guion_huella")); }
      for (const next of Object.values(row)) if (Array.isArray(next)) next.forEach(check); else check(next);
    }
    check(result);
  }
});

test("precio verificado superior a USD 0.60 no se convierte en bloqueo", () => {
  const model = { id: HYBRID_VIDEO_MODEL, canonical_slug: "fixture", supported_durations: [5], supported_resolutions: ["720p"], supported_aspect_ratios: ["9:16"], supported_frame_images: ["first_frame"], pricing_skus: { cents_per_video_output_second_720p: "30", cents_per_image_input: "1" } };
  const serving = { data: { id: HYBRID_VIDEO_MODEL, architecture: { output_modalities: ["video"] }, endpoints: [{ tag: "fixture" }] } };
  assert.equal(quoteVideo({ data: [model] }, serving)?.totalUsd, "1.51000000");
  assert.equal(quoteVideo({ data: [{ ...model, pricing_skus: {} }] }, serving)?.totalUsd, null);
});

test("guion largo y tomas desiguales: montaje ampliado, marcas conservadas y ritmo fijo", { timeout: 120_000 }, async () => {
  const previous = process.env.STUDIO_MEDIA_ROOT; const root = await mkdtemp(join(tmpdir(), "delta-audio-fit-")); process.env.STUDIO_MEDIA_ROOT = root;
  try {
    const durations = [6, 12, 4, 18, 8, 12]; const sections: AudioPart[] = [];
    const plan = fixtureShortPlan("Un relato más largo conservado sin acortar palabras", { version: 1, duration: 30, style: "editorial" });
    for (const [index, duration] of durations.entries()) {
      const tokens = Array.from({ length: 55 }, (_, word) => `palabra${index}_${word}`);
      plan.bloques[index].texto = tokens.join(" ");
      const pcm = Buffer.alloc(duration * SAMPLE_RATE * 2);
      for (let sample = 0; sample < pcm.length / 2; sample++) pcm.writeInt16LE(Math.round(Math.sin(2 * Math.PI * 220 * sample / SAMPLE_RATE) * 5000), sample * 2);
      sections.push({ id: `SB${index + 1}`, blocks: [plan.bloques[index].id], pcm, estimated: false, marks: tokens.map((w, i) => ({ w, s: i * duration / tokens.length, e: (i + .8) * duration / tokens.length })) });
    }
    assert.equal(validateShortPlan(plan, { version: 1, duration: 30, style: "editorial" }).bloques[3].texto, plan.bloques[3].texto);
    const slots = allocateShortSeconds(sections, 30); assert.ok(slots[3] > slots[2]);
    const context = { claim: { id: "fixture", studioId: "fixture", leaseId: "fixture" }, projectId: "fixture", signal: new AbortController().signal, voice: voiceOptions.parse({ voz_id: "fixture-only" }), rate: null, fixture: true, slotSeconds: 5, update: async () => {} };
    const fitted = await assembleVoice(plan.bloques, sections, context);
    const output = fitted.outputs; const file = fitted.files.find(file => file.name === "narracion.wav")!; const pcm = wavPcm(await readBlob(file.checksum));
    assert.ok(Math.abs(durationFor(pcm) - 48) < .2); assert.ok(Math.abs(Number(output.duracion) - durationFor(pcm)) < .001);
    const marks = output.palabras as unknown as { w: string; s: number; e: number }[];
    assert.equal(marks.map(mark => mark.w).join(" "), plan.bloques.map(block => block.texto).join(" ")); assert.ok(marks.every(mark => mark.e <= durationFor(pcm) + .001 && mark.s <= mark.e));
    assert.ok((output.avisos_audio as unknown[]).length > 0);
    // atempo preserves pitch: the synthetic voiced tone remains near 220 Hz after acceleration.
    const start = Math.round(.5 * SAMPLE_RATE); const end = start + SAMPLE_RATE; let crossings = 0;
    for (let sample = start + 1; sample < end; sample++) if (pcm.readInt16LE((sample - 1) * 2) < 0 && pcm.readInt16LE(sample * 2) >= 0) crossings++;
    assert.ok(crossings > 200 && crossings < 240, `pitch=${crossings}`);
    const automatic = await assembleVoice(plan.bloques, sections.map((part, index) => ({
      ...part, pcm: part.pcm.subarray(0, (index ? 4 : 1) * SAMPLE_RATE * 2),
      marks: [{ w: String(index), s: 0, e: index ? 4 : 1 }],
    })), { ...context, flexibleDuration: true, minimumSeconds: 35, voice: voiceOptions.parse({ voz_id: "fixture-only", velocidad: "fast" }) });
    assert.equal(automatic.outputs.duracion, 35);
    const segments = automatic.outputs.secciones;
    assert.ok(Array.isArray(segments));
    assert.ok(segments.every(segment => typeof segment === "object" && segment && "ritmo_aplicado" in segment && segment.ritmo_aplicado === 1.5));
    const hook = segments[0];
    assert.ok(hook && typeof hook === "object" && "t_out" in hook && Number(hook.t_out) < 1);
  } finally { if (previous === undefined) delete process.env.STUDIO_MEDIA_ROOT; else process.env.STUDIO_MEDIA_ROOT = previous; await rm(root, { recursive: true, force: true }); }
});

test("metadatos ausentes se recuperan conservando la narración y el diagnóstico de esquema queda sanitizado", () => {
  const plan = fixtureShortPlan("Metadatos incompletos de una narración existente", { version: 1, duration: 30, style: "editorial" });
  const context = { project: { name: "Fixture", config: { shorts: { version: 1, duration: 30, style: "editorial" } }, steps: [{ key: "guion", params: {}, outputs: { bloques: plan.bloques.map(block => ({ id: block.id, texto: block.texto })) } }] } } as unknown as StageContext;
  normalizeShortMetadata(context);
  const saved = context.project.steps[0].outputs as { short_plan: { bloques: { texto: string }[] } };
  assert.deepEqual(saved.short_plan.bloques.map(block => block.texto), plan.bloques.map(block => block.texto));
  const error = codexFailure("invalid_json_schema: required must include every key; missing guion_huella secret-not-for-logs", "", 1);
  assert.equal((error.cause as { code: string }).code, "SCHEMA_REQUIRED_PROPERTIES"); assert.ok(!JSON.stringify(error).includes("secret-not-for-logs"));
});

test("Historia dinámica: referencias opcionales, primer beat <=2 s y cierre sin CTA; legado conserva Clásico", () => {
  const legacy = {}; assert.equal(storyStyleOf(legacy), "clasico"); assert.deepEqual(legacy, {});
  const direction = fixtureHybridDirection(); direction.escenas[0].beat = 3.5;
  const dynamic = stampStory(direction, { preset_narrativo: "historia_dinamica" }, true);
  assert.equal(dynamic.escenas[0].beat, 2); assert.equal(dynamic.historia?.cta_comercial, false);
  assert.match(dynamicStoryInstruction, /problema debe entenderse con la voz apagada/); assert.match(dynamicStoryInstruction, /resolución antes de explicarla/);
  assert.ok(shortRequestSchema.safeParse({ idea: "Una historia original sin fotos adjuntas", duracion: 30, estilo: "editorial", movimiento: "hibrido", preset_narrativo: "historia_dinamica" }).success);
});
