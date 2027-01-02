import "dotenv/config";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import pg from "pg";
import { getPrisma } from "@/lib/prisma";
import { motionDraft } from "@/schemas/motion.schema";
import { createJobInput, jobPayload } from "@/server/domain/job";
import { asJsonObject } from "@/server/domain/json";
import { hashPassword } from "@/server/security/legacy-password";
import { readDatabaseUrl } from "@/server/config/environment";
import { createShort } from "@/server/services/short.service";
import { changeShortSetup } from "@/server/services/short-setup.service";
import { editProviderKeys } from "@/server/services/provider.service";
import { editStep } from "@/server/services/project.service";
import { enqueueJob, readJobProgress, resumeJob } from "@/server/services/job.service";
import { cancelJob, claimJob, heartbeat, requireLease } from "@/server/repository/job.repository";
import { completedReceipt } from "@/server/repository/accounting.repository";
import { loadGeneration } from "@/server/repository/generation.repository";
import { executeJob } from "@/server/worker/queue";
import { runStage } from "@/server/pipeline/run-stage";
import { saveMotionPlan } from "@/server/services/motion-plan.service";
import { reuseShot, storeShot } from "@/server/storage/exports";

test("diez ideas, dos workers, pausa y recuperación de render tras tres escenas", { timeout: 600_000 }, async () => {
  const previous = { ...process.env };
  const root = await mkdtemp(join(tmpdir(), "delta-recovery-test-"));
  const connection = new URL(readDatabaseUrl(process.env.DATABASE_URL));
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(connection.hostname));
  const name = `delta_recovery_test_${randomBytes(8).toString("hex")}`;
  const administration = new URL(connection); administration.pathname = "/postgres"; connection.pathname = `/${name}`;
  const admin = new pg.Client({ connectionString: administration.href });
  const schema = new pg.Client({ connectionString: connection.href });
  let created = false;
  await admin.connect();
  try {
    await admin.query(`CREATE DATABASE "${name}"`); created = true; await schema.connect();
    for (const entry of (await readdir("prisma/migrations", { withFileTypes: true })).filter((entry) => entry.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) await schema.query(await readFile(join("prisma/migrations", entry.name, "migration.sql"), "utf8"));
    Object.assign(process.env, { DATABASE_URL: connection.href, STUDIO_PROVIDER_MODE: "fixture", STUDIO_MEDIA_ROOT: join(root, "media"), STUDIO_EXPORT_ROOT: join(root, "exports"),
      STUDIO_MOTION_PREVIEW_ROOT: join(root, "previews"), STUDIO_DIAGNOSTIC_ROOT: join(root, "diagnostics"), STUDIO_SECRET_KEY: randomBytes(32).toString("base64"),
      STUDIO_PROVIDER_ACCOUNTS: "{}", STUDIO_FIXTURE_DELAY_MS: "0", R2_ENDPOINT: "", R2_ACCESS_KEY_ID: "", R2_SECRET_ACCESS_KEY: "", R2_BUCKET_NAME: "", R2_PUBLIC_URL: "" });
    const database = getPrisma();
    const user = await database.user.create({ data: { username: "motion-qa", displayName: "QA Escenas animadas", passwordHash: await hashPassword("motion-fixture-123"), studio: { create: {} } }, include: { studio: true } });
    assert.ok(user.studio); const studio = user.studio.id;
    await editProviderKeys(studio, { cartesia: "synthetic-only", openrouter: "synthetic-only" });
    await changeShortSetup(studio, { accion: "completar_simulacion" }, new AbortController().signal);
    const createdShort = await createShort(studio, { idea: "Una venta cambia el estado y una notificación lleva a una respuesta clara.", duracion: 30, estilo: "editorial", movimiento: "capas", modelo: "gpt-6-luna", esfuerzo: "medium" });
    const pid = createdShort.proyecto.id;
    const command = (steps: string[], mode = "pendientes") => createJobInput.parse({ proyecto: pid, opciones: { selected: steps, mode } });
    const settings = { leaseMs: 60_000, heartbeatMs: 10_000, pollMs: 100, fixtureDelayMs: 0 };
    const signal = new AbortController().signal;
    const other = await database.user.create({ data: { username: "second", passwordHash: "fixture", studio: { create: {} } }, include: { studio: true } });
    assert.ok(other.studio);
    const stranger = other.studio.id;
    const duplicate = await Promise.all([1, 2].map(() => enqueueJob(studio, command(["guion"]), "first")));
    const first = duplicate[0].trabajo_id;
    assert.equal(duplicate[1].trabajo_id, first);
    const ids = [first];
    for (let index = 1; index < 10; index++) {
      const short = await createShort(studio, { idea: `Viaje número ${index} en tren por la montaña con mi gato.`,
        duracion: 30, estilo: "editorial", movimiento: "capas", modelo: "gpt-6-luna", esfuerzo: "medium" });
      const request = createJobInput.parse({ proyecto: short.proyecto.id, opciones: { selected: ["guion"] } });
      ids.push((await enqueueJob(studio, request, "idea-" + index)).trabajo_id);
    }
    assert.equal(new Set(ids).size, 10);
    assert.equal(await cancelJob(stranger, first), null);
    await assert.rejects(readJobProgress(stranger, first));
    assert.ok((await cancelJob(studio, ids[9]))?.accepted);
    const worker = async () => {
      let claim = await claimJob(settings.leaseMs);
      while (claim) {
        await executeJob(claim, settings, signal);
        claim = await claimJob(settings.leaseMs);
      }
    };
    await Promise.all([worker(), worker()]);
    assert.equal(await database.job.count({ where: { state: "succeeded" } }), 9);
    assert.equal(await database.job.count({ where: { state: "canceled" } }), 1);
    await saveMotionPlan(studio, pid, { modo: "capas", plan: motionDraft(6) });
    process.env.STUDIO_DAILY_LIMIT_USD = "0";
    const voice = await enqueueJob(studio, command(["voz", "revision_audio"]));
    await worker();
    const paused = await readJobProgress(studio, voice.trabajo_id);
    assert.equal(paused.error, "DAILY_BUDGET_EXCEEDED");
    assert.ok(paused.pausado_por_presupuesto);
    assert.equal(await database.costEvent.count(), 0);
    await assert.rejects(resumeJob(stranger, voice.trabajo_id));
    process.env.STUDIO_DAILY_LIMIT_USD = "1.50";
    await resumeJob(studio, voice.trabajo_id);
    await assert.rejects(resumeJob(studio, voice.trabajo_id));
    await worker();
    const audio = await readJobProgress(studio, voice.trabajo_id);
    assert.equal(audio.estado_interno, "succeeded", audio.mensaje);
    assert.ok(audio.etapas.every(stage => stage.version === 1 && stage.huella?.length === 64 && stage.progreso === 1));
    assert.ok(Number(audio.etapas.find(stage => stage.paso === "voz")?.gasto_usd) > 0);
    const costs = await database.costEvent.count();
    assert.ok(costs > 0);
    const operation = await database.jobOperation.findFirstOrThrow({ where: { jobId: voice.trabajo_id }, include: { job: true } });
    assert.ok(operation.job.projectId);
    assert.ok(await completedReceipt(studio, operation.job.projectId, operation.key, true));
    assert.equal(await completedReceipt(stranger, operation.job.projectId, operation.key, true), null);
    assert.equal(await completedReceipt(studio, operation.job.projectId, operation.key, false), null);
    await editStep(studio, pid, "render", { params: { ancho: 540, alto: 960, fps: 24 } });
    const visual = await enqueueJob(studio, command(["assets", "callouts"]));
    await worker();
    const prepared = await readJobProgress(studio, visual.trabajo_id);
    assert.equal(prepared.estado_interno, "succeeded", prepared.mensaje);
    const render = await enqueueJob(studio, command(["render"]));
    const claim = await claimJob(settings.leaseMs);
    assert.ok(claim);
    assert.equal(claim.id, render.trabajo_id);
    const { job, project } = await loadGeneration(claim);
    assert.deepEqual(job.steps, ["render"]);
    const pending = await database.job.create({ data: {
      studioId: stranger, projectKey: "other", kind: "pipeline", steps: ["render"], usesRender: true,
      inputHash: "other", message: "fixture", payload: asJsonObject(job.payload), estimatedMs: 1,
    } });
    assert.ok(await heartbeat(claim, settings.leaseMs));
    assert.equal(await claimJob(settings.leaseMs), null);
    await cancelJob(stranger, pending.id);
    let started = 0;
    const interrupt = new AbortController();
    await assert.rejects(runStage({ job, project, claim, signal: interrupt.signal, payload: jobPayload.parse(job.payload),
      update: async (_, message) => {
        if (message.startsWith("Componiendo plano")) started++;
        if (started === 4) interrupt.abort();
        interrupt.signal.throwIfAborted();
      },
    }, "render"), { name: "AbortError" });
    assert.equal(started, 4);
    const exportsRoot = join(root, "exports");
    const clips = (await readdir(exportsRoot)).filter(file => file.endsWith(".clip"));
    assert.equal(clips.length, 3);
    await database.job.update({ where: { id: claim.id }, data: { leaseUntil: new Date(0) } });
    const claims = await Promise.all([claimJob(settings.leaseMs), claimJob(settings.leaseMs)]);
    const recovered = claims.find(Boolean);
    assert.ok(recovered);
    assert.equal(claims.filter(Boolean).length, 1);
    assert.equal(recovered.id, claim.id);
    assert.notEqual(recovered.leaseId, claim.leaseId);
    assert.ok(!await heartbeat(claim, settings.leaseMs));
    await assert.rejects(database.$transaction(db => requireLease(db, claim)));
    await executeJob(recovered, settings, signal);
    const final = await readJobProgress(studio, claim.id);
    assert.equal(final.estado_interno, "succeeded", final.mensaje);
    assert.equal(asJsonObject(final.resultado).clips_reutilizados, 3);
    assert.equal(await database.costEvent.count(), costs);
    assert.equal(await database.costEvent.count({ where: { simulated: false } }), 0);
    assert.equal(await database.export.count(), 1);
    assert.deepEqual((await readJobProgress(studio, voice.trabajo_id)).etapas, audio.etapas);
    const digest = clips[0].slice(5, -5);
    const local = join(root, "verify.mp4");
    await writeFile(join(exportsRoot, clips[0]), "corrupt");
    assert.equal(await reuseShot(digest, local), null);
    await writeFile(local, "replacement");
    await storeShot(digest, local, { verified: true });
    assert.deepEqual((await reuseShot(digest, local))?.evidence, { verified: true });
  } finally {
    await schema.end(); await getPrisma().$disconnect();
    if (created) await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`);
    await admin.end();
    for (const key of Object.keys(process.env)) if (!Object.hasOwn(previous, key)) delete process.env[key];
    Object.assign(process.env, previous);
    assert.ok(resolve(root).startsWith(resolve(tmpdir())) && root.includes("delta-recovery-test-"));
    await rm(root, { recursive: true, force: true });
  }
});
