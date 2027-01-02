import assert from "node:assert/strict";
import sharp from "sharp";
import { getPrisma } from "@/lib/prisma";
import { createJobInput } from "@/server/domain/job";
import { createShort } from "@/server/services/short.service";
import { editStep } from "@/server/services/project.service";
import { enqueueJob } from "@/server/services/job.service";
import { actEditorialFrame } from "@/server/services/editorial-frame.service";
import { actSceneFrame, sceneFramesView, type SceneFrameTransport } from "@/server/services/editorial-scene-frames.service";
import { editorialTotalQuote } from "@/server/services/editorial-total-quote.service";
import { findProject } from "@/server/repository/project.repository";
import { editorialTimeline } from "@/server/pipeline/editorial-timeline";
import { asJsonObject } from "@/server/domain/json";

export async function testCartoonProduction(studio: string, run: (id: string, expected?: string) => Promise<unknown>) {
  const db = getPrisma();
  const { proyecto } = await createShort(studio, { idea: "Cuento de ficción de un teléfono en el taller", duracion: 45, estilo: "comic", flujo_idea_v2: true, premium: {} });
  const pid = proyecto.id;
  await editStep(studio, pid, "render", { params: { ancho: 360, alto: 640, fps: 12 } });
  const voice = await enqueueJob(studio, createJobInput.parse({ proyecto: pid, tipo: "pipeline", opciones: { selected: ["revision_audio"], mode: "pendientes" } }));
  await run(voice.trabajo_id);
  const project = await db.project.findFirstOrThrow({ where: { studioId: studio, publicId: pid } });
  const narration = () => db.stepState.findMany({
    where: { projectId: project.id, key: { in: ["guion", "voz", "revision_audio"] } },
    orderBy: { key: "asc" }, select: { key: true, activeNumber: true, outputs: true },
  });
  const before = await narration();
  const purchases: string[] = [];
  const transport: SceneFrameTransport = {
    async image(input) {
      assert.match(input.prompt, /No text/);
      assert.equal(input.aspect, "9:16");
      purchases.push(input.prompt);
      const bytes = await sharp({ create: { width: 360, height: 640, channels: 3, background: { r: 240, g: 220, b: purchases.length * 25 } } }).png().toBuffer();
      return { bytes };
    },
    review: async () => ({ layout: "single", captions: false }),
  };
  async function generate(id: string) {
    const quote = await actSceneFrame(studio, pid, id, "cotizar");
    const token = quote.scenes.find(scene => scene.id === id)?.quote?.token;
    assert.ok(token);
    const result = await actSceneFrame(studio, pid, id, "generar", token, transport);
    const frame = result.scenes.find(scene => scene.id === id)?.frame;
    assert.ok(frame);
    await actSceneFrame(studio, pid, id, "aprobar", frame.id, transport);
  }
  async function animate() {
    const queued = await actEditorialFrame(studio, pid, "animar");
    assert.ok("trabajo_id" in queued);
    await run(String(queued.trabajo_id), "review");
    const state = await db.stepState.findFirstOrThrow({ where: { projectId: project.id, key: "render" } });
    const output = asJsonObject(state.outputs);
    assert.equal(output.requiere_revision, true);
    assert.match(String(output.revision_final), /revision-final.json$/);
    assert.deepEqual(output.resolucion, [1080, 1920]);
    assert.ok(!output.descarga);
    return output;
  }
  const current = await findProject(studio, pid);
  assert.ok(current);
  await assert.rejects(editorialTimeline({
    ...current, config: { ...asJsonObject(current.config), shorts: { modalidad: "local", style: "cartoon", duration: 57 } },
  }), { code: "EDITORIAL_MODE" });
  const initial = await editorialTotalQuote(studio, pid);
  assert.equal(initial.images.length, 6);
  assert.equal(initial.pendingClips, 0);
  assert.ok("videoModel" in initial);
  assert.equal(initial.videoModel, null);
  for (const base of initial.images) await generate(base.id);
  assert.equal((await animate()).planos, 11);
  const originals = await sceneFramesView(studio, pid);
  await generate("S003");
  const revised = await sceneFramesView(studio, pid);
  assert.deepEqual(revised.scenes.filter((scene, index) => scene.frame?.id !== originals.scenes[index].frame?.id).map(scene => scene.id), ["S003"]);
  assert.equal(purchases.length, 7);
  assert.equal((await animate()).clips_reutilizados, 9);
  assert.deepEqual(await narration(), before);
  assert.equal(await db.jobOperation.count({ where: { job: { projectId: project.id }, key: { startsWith: "editorial:" } } }), 0);
}
