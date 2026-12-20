import "dotenv/config";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import sharp from "sharp";
import { getPrisma } from "@/lib/prisma";
import { fixtureHybridDirection } from "@/schemas/hybrid.schema";
import { motionSvg } from "@/lib/motion-scene";
import { asJsonObject } from "@/server/domain/json";
import { jobPayload } from "@/server/domain/job";
import { currentVideoQuote } from "@/server/providers/openrouter-video";
import { insertJob, claimJob, closeJob, heartbeat, reportProgress } from "@/server/repository/job.repository";
import { loadGeneration } from "@/server/repository/generation.repository";
import { writeStudio } from "@/server/repository/studio.repository";
import { hybridSpending } from "@/server/repository/hybrid.repository";
import { hybridClip } from "@/server/pipeline/hybrid-clip";
import { readBlob } from "@/server/storage/media";
import { StageFailure } from "@/server/errors/job-errors";

assert.equal(process.env.STUDIO_RUN_HYBRID_PILOT, "1", "El piloto real requiere activación explícita.");
assert.equal(process.env.STUDIO_PROVIDER_MODE ?? "live", "live");
const d = getPrisma(); const controller = new AbortController();
try {
  const project = await d.project.findUniqueOrThrow({ where: { id: "cmx7jzdvx0001v4v01jw33xt1" } });
  assert.ok(project.publicId.startsWith("quedan_cinco_version_2_"));
  const dedupeKey = `hybrid-pilot:${project.id}:cinco-v1`;
  assert.equal(await d.job.count({ where: { dedupeKey } }), 0, "Este piloto ya fue solicitado. Consultá el resultado guardado, sin reenviarlo.");
  assert.equal(await d.job.count({ where: { state: { in: ["queued", "running"] } } }), 0, "Hay otro trabajo activo; no se interrumpe.");
  const directory = resolve("exports/hybrid-pilot"); await mkdir(directory, { recursive: true });
  const quote = await currentVideoQuote(project.studioId, controller.signal);
  if (!quote || quote.totalUsd === null || Number(quote.totalUsd) > 0.16) {
    await writeFile(join(directory, "report.json"), JSON.stringify({ sent: false, reason: "No se confirmó la cotización delimitada de USD 0.16 para 5 s, 720p, 9:16 con fotograma.", realCost: null }, null, 2));
    console.log("No se envió: cotización del piloto no confirmada.");
  } else {
    const script = await d.stepState.findUniqueOrThrow({ where: { projectId_key: { projectId: project.id, key: "guion" } } });
    const params = asJsonObject(script.params);
    const payload = jobPayload.parse({ providerMode: "live", adjustment: { model: params.modelo ?? "gpt-6-sol", effort: params.esfuerzo ?? "medium" },
      estimatedUsd: quote.totalUsd, rateUsd: null, stageMs: [240_000], effectiveVoice: {}, title: "Piloto de escena: ¿Cinco?" });
    const job = await writeStudio(project.studioId, (database) => insertJob(database, { studioId: project.studioId, projectId: project.id, projectKey: project.publicId, kind: "hybrid-pilot", payload: asJsonObject(payload), steps: ["assets"], message: "Piloto de una escena sintética, sin voz", estimatedMs: 240_000, usesVoice: false, usesImage: true, usesRender: false, usesCodex: false, dedupeKey, inputHash: createHash("sha256").update(dedupeKey).digest("hex") }));
    const claim = await claimJob(60_000); assert.ok(claim); assert.equal(claim.id, job.id);
    const timer = setInterval(() => { void heartbeat(claim, 60_000).then((valid) => { if (!valid) controller.abort(); }).catch(() => controller.abort()); }, 10_000);
    try {
      const generation = await loadGeneration(claim); const direction = fixtureHybridDirection(0);
      const scene = direction.escenas[1]; scene.clip = true; scene.titulo = "¿Cinco?"; scene.mensaje = "¿Te queda una?";
      scene.actuacion = "incredulidad"; scene.intensidad = 1;
      scene.anticipacion = "The merchant calmly sees a notification outside the frame and looks toward it, with a short pause.";
      scene.accion_central = "He looks at the empty shelf, raises his eyebrows and opens his eyes in disbelief, bringing one hand to his chin.";
      scene.reaccion = "He holds the surprised expression briefly, exhales, lowers the hand and settles into a relaxed slight smile.";
      await writeFile(join(directory, "first-frame.png"), await sharp(Buffer.from(motionSvg(scene, direction.entorno, 0, 720, 1280, "plate"))).png().toBuffer());
      const result = await hybridClip({ ...generation, claim, payload, signal: controller.signal, update: async (progress, message) => reportProgress(claim, "assets", progress * 9000, message) }, direction, scene, false, undefined, false);
      if (result.file) await writeFile(join(directory, "Cinco-piloto-5s.mp4"), await readBlob(result.file.checksum));
      const ledger = await hybridSpending(project.id);
      await writeFile(join(directory, "report.json"), JSON.stringify({ jobId: job.id, sent: true, quote, result: result.reason, file: Boolean(result.file), realCost: result.realCost ?? null, ledger, voiceRequests: 0, imageRequests: 0, maximumVideoSubmissions: 1, syntheticFirstFrame: true }, null, 2));
      await closeJob(claim);
      console.log({ pilotJob: job.id, file: Boolean(result.file), result: result.reason, confirmedUsd: result.realCost ?? null, voiceRequests: 0 });
    } catch (error) {
      await closeJob(claim, new StageFailure("HYBRID_PILOT_FAILED", "El piloto no completó su verificación. No se reenvía automáticamente."));
      throw error;
    } finally { clearInterval(timer); }
  }
} finally { await d.$disconnect(); }
