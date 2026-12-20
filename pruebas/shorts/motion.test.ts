import "dotenv/config";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { createRequire } from "node:module";
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { test } from "node:test";
import pg from "pg";
import sharp from "sharp";
import { getPrisma } from "@/lib/prisma";
import { motionLayers, layerState, motionSvg } from "@/lib/motion-scene";
import { motionDraft, motionPlan, MOTION_ACTIONS } from "@/schemas/motion.schema";
import { createJobInput } from "@/server/domain/job";
import { hashPassword } from "@/server/security/legacy-password";
import { readDatabaseUrl } from "@/server/config/environment";
import { createShort, shortsForStudio } from "@/server/services/short.service";
import { changeShortSetup } from "@/server/services/short-setup.service";
import { editProviderKeys } from "@/server/services/provider.service";
import { editStep, getProject } from "@/server/services/project.service";
import { enqueueJob, planJob } from "@/server/services/job.service";
import { cancelJob, claimJob } from "@/server/repository/job.repository";
import { executeJob } from "@/server/worker/queue";
import { exportHistory, exportResponse } from "@/server/services/export.service";
import { saveMotionPlan } from "@/server/services/motion-plan.service";
import { readBlob } from "@/server/storage/media";
import { renderMotionClip, verifySceneMotion } from "@/server/pipeline/motion-render";
import { verifyR2Fixture } from "./r2-fixture";
import { motionPreviewResponse, prepareMotionPreview } from "@/server/services/motion-preview.service";

test("acciones independientes del fondo, enum estricto y texto escapado", async () => {
  const plan = motionDraft(6);
  assert.ok(!motionPlan.safeParse({ ...plan, aprobado: false }).success);
  assert.ok(!motionPlan.safeParse({ ...plan, escenas: [plan.escenas[0], plan.escenas[0]] }).success);
  for (const action of MOTION_ACTIONS) {
    const scene = { ...plan.escenas[0], accion: action.value };
    const layers = motionLayers(scene);
    const background = layers.find((entry) => entry.id === "fondo"); assert.ok(background);
    assert.deepEqual(layerState(background, 0.5), { ...layerState(background, 3.5), t: 0.5 });
    assert.ok((await verifySceneMotion(scene, "local")).fixedBackground);
  }
  const svg = motionSvg({ ...plan.escenas[0], titulo: '<script>alert("x")</script>' }, "local", 1);
  assert.ok(!svg.includes("<script>"));
  const hand = motionLayers(plan.escenas[0]).find((entry) => entry.id === "mano"); assert.ok(hand);
  const box = motionLayers(plan.escenas[0]).find((entry) => entry.id === "objeto"); assert.ok(box);
  assert.notEqual(layerState(hand, 1.5).x, layerState(hand, 3.5).x);
  assert.notEqual(layerState(box, 1.5).x, layerState(box, 3.5).x);
});

test("Short Studio: prueba de 5s y MP4 completo por capas, sin proveedores reales y con regeneración selectiva", { timeout: 1_200_000 }, async () => {
  const previous = { ...process.env };
  const root = await mkdtemp(join(tmpdir(), "delta-motion-test-"));
  const connection = new URL(readDatabaseUrl(process.env.DATABASE_URL));
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(connection.hostname));
  const name = `delta_motion_test_${randomBytes(8).toString("hex")}`;
  const administration = new URL(connection); administration.pathname = "/postgres"; connection.pathname = `/${name}`;
  const admin = new pg.Client({ connectionString: administration.href });
  const schema = new pg.Client({ connectionString: connection.href });
  let created = false; let server: ChildProcess | undefined;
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
    async function run(steps: string[]) {
      const queued = await enqueueJob(studio, command(steps)); const claim = await claimJob(settings.leaseMs); assert.ok(claim); assert.equal(claim.id, queued.trabajo_id);
      await executeJob(claim, settings, new AbortController().signal);
      const job = await database.job.findUniqueOrThrow({ where: { id: claim.id } }); assert.equal(job.state, "succeeded", `${job.errorCode}: ${job.message}`); return job;
    }
    await assert.rejects(planJob(studio, command(["render"])), /acciones de todas las escenas/);
    assert.equal(await database.job.count(), 0, "El preflight frena antes de cualquier proveedor.");
    await run(["guion"]);
    const before = await getProject(studio, pid);
    const script = JSON.stringify(before.pasos.find((step) => step.id === "guion")?.salidas);
    const plan = motionDraft(6);
    plan.escenas[0].titulo = "Sale un pedido"; plan.escenas[1].mensaje = "¿Te queda una?";
    plan.escenas[2].titulo = "Registrar la venta"; plan.escenas[3].mensaje = "Recién salió la última.";
    plan.escenas[4].titulo = "Volvamos un momento"; plan.escenas[5].titulo = "El estado acompaña la acción";
    await saveMotionPlan(studio, pid, { modo: "capas", plan });
    const output = resolve("exports/motion-mvp"); await mkdir(output, { recursive: true });
    await renderMotionClip(plan.escenas[0], plan.entorno, { directory: output, name: "Escena-animada-5s.mp4", width: 540, height: 960, fps: 24, frames: 120, signal: new AbortController().signal });
    const frames = [0.2, 1.5, 2.4, 3.9];
    for (const [i, time] of frames.entries()) await sharp(Buffer.from(motionSvg(plan.escenas[0], plan.entorno, time))).png().toFile(join(output, `frame-${i}.png`));
    console.log("Clip de cinco segundos y fotogramas preparados.");
    const request = new Request("http://127.0.0.1:3000/preview", { method: "POST" });
    const preview = await prepareMotionPreview(request, studio, pid, "S001");
    const previewRequest = new Request(`http://127.0.0.1:3000${preview.url}`, { headers: { range: "bytes=0-127" } });
    const response = await motionPreviewResponse(previewRequest, studio, pid, "S001"); assert.equal(response.status, 206); assert.equal((await response.arrayBuffer()).byteLength, 128);
    await assert.rejects(motionPreviewResponse(previewRequest, "other-studio", pid, "S001"));
    await run(["voz", "revision_audio"]);
    const voiced = await getProject(studio, pid); const voice = JSON.stringify(voiced.pasos.find((step) => step.id === "voz")?.salidas);
    await editStep(studio, pid, "render", { params: { ancho: 540, alto: 960, fps: 24 } });
    const full = await run(["assets", "callouts", "render"]);
    assert.equal(full.usesImage, false); assert.equal(full.usesVoice, false); assert.equal(full.usesCodex, false);
    const current = await getProject(studio, pid);
    assert.equal(JSON.stringify(current.pasos.find((step) => step.id === "guion")?.salidas), script);
    assert.equal(JSON.stringify(current.pasos.find((step) => step.id === "voz")?.salidas), voice);
    const project = await database.project.findFirstOrThrow({ where: { studioId: studio, publicId: pid } });
    const exported = await database.export.findFirstOrThrow({ where: { projectId: project.id }, orderBy: { createdAt: "desc" } });
    const finalPath = join(output, "Short-animado-fixture-30s.mp4");
    await copyFile(join(root, "exports", `${exported.id}.mp4`), finalPath);
    const probe = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", finalPath], { encoding: "utf8", windowsHide: true }));
    assert.equal(Number(probe.format.duration), 30); assert.equal(probe.streams[0].width, 540); assert.equal(probe.streams[0].height, 960);
    assert.ok(probe.streams.some((stream: { codec_type: string }) => stream.codec_type === "audio"));
    execFileSync("ffmpeg", ["-v", "error", "-i", finalPath, "-f", "null", "NUL"], { windowsHide: true });
    const reportFile = await database.projectArtifact.findFirstOrThrow({ where: { projectId: project.id, path: { endsWith: "movimiento-verificado.json" } }, include: { artifact: true } });
    const checks = JSON.parse((await readBlob(reportFile.artifact.checksum)).toString("utf8"));
    assert.equal(checks.escenas.length, 6); assert.ok(checks.escenas.every((scene: { fixedBackground: boolean; changedPixels: number }) => scene.fixedBackground && scene.changedPixels > 300));
    await writeFile(join(output, "qa.json"), JSON.stringify({ probe, checks, providers: "fixture only", realProviderRequests: 0 }, null, 2));
    assert.ok((await shortsForStudio(studio)).shorts[0].portada);
    plan.escenas[0].beat = 2;
    await saveMotionPlan(studio, pid, { modo: "capas", plan });
    assert.deepEqual((await planJob(studio, command(["render"]))).pasos, ["callouts", "render"]);
    const second = await run(["render"]);
    assert.equal(second.usesCodex, false); assert.equal(second.usesVoice, false); assert.equal(second.usesImage, false);
    assert.equal((await shortsForStudio(studio)).shorts.length, 1);
    assert.equal((await shortsForStudio(studio)).shorts[0].id, pid);
    const history = await exportHistory(studio, pid); assert.equal(history.versiones.length, 2);
    for (const version of history.versiones) {
      assert.ok("vista" in version.video);
      const url = "http://127.0.0.1:3000" + ("vista" in version.video ? version.video.vista : "");
      const response = await exportResponse(new Request(url, { headers: { range: "bytes=0-127" } }), studio, pid, url.split("/").at(-1) ?? "");
      assert.equal(response.status, 206); assert.equal((await response.arrayBuffer()).byteLength, 128);
    }
    const cancelled = await enqueueJob(studio, command(["render"], "todo"));
    await cancelJob(studio, cancelled.trabajo_id);
    assert.equal((await exportHistory(studio, pid)).versiones.length, 2);
    const originalFfmpeg = process.env.STUDIO_FFMPEG_BINARY;
    process.env.STUDIO_FFMPEG_BINARY = join(root, "absent-ffmpeg.exe");
    const failed = await enqueueJob(studio, command(["render"], "todo")); const failClaim = await claimJob(settings.leaseMs); assert.ok(failClaim); assert.equal(failClaim.id, failed.trabajo_id);
    await executeJob(failClaim, settings, new AbortController().signal);
    assert.equal((await database.job.findUniqueOrThrow({ where: { id: failed.trabajo_id } })).state, "failed");
    if (originalFfmpeg) process.env.STUDIO_FFMPEG_BINARY = originalFfmpeg; else delete process.env.STUDIO_FFMPEG_BINARY;
    assert.equal((await exportHistory(studio, pid)).versiones.length, 2);
    assert.ok((await getProject(studio, pid)).video.vista);
    assert.equal(JSON.stringify((await getProject(studio, pid)).pasos.find((step) => step.id === "voz")?.salidas), voice);
    assert.equal(JSON.stringify((await getProject(studio, pid)).pasos.find((step) => step.id === "guion")?.salidas), script);
    await saveMotionPlan(studio, pid, { modo: "hibrido" });
    assert.deepEqual((await planJob(studio, command(["render"]))).pasos, ["assets", "callouts", "render"]);
    const converted = await enqueueJob(studio, command(["render"]));
    const convertedJob = await database.job.findUniqueOrThrow({ where: { id: converted.trabajo_id } });
    assert.equal(convertedJob.usesVoice, false); assert.equal(convertedJob.usesCodex, true);
    await cancelJob(studio, converted.trabajo_id);
    assert.equal((await shortsForStudio(studio)).shorts.length, 1);
    await saveMotionPlan(studio, pid, { modo: "capas", plan });
    const actPreview = await prepareMotionPreview(request, studio, pid, "S002");
    const acted = await motionPreviewResponse(new Request(`http://127.0.0.1:3000${actPreview.url}`), studio, pid, "S002");
    await writeFile(join(output, "Actuacion-incredulidad-5s.mp4"), Buffer.from(await acted.arrayBuffer()));
    for (const [index, time] of [1.2, 1.8, 2.6, 4.4].entries()) await sharp(Buffer.from(motionSvg(plan.escenas[1], plan.entorno, time))).png().toFile(join(output, `actuacion-${index}.png`));

    console.log({ r2Fixture: await verifyR2Fixture(studio, pid, project.id) });
    if (process.env.STUDIO_MOTION_QA === "1") {
      const require = createRequire(import.meta.url);
      server = spawn(process.execPath, [require.resolve("next/dist/bin/next"), "start", "--hostname", "127.0.0.1", "--port", "3000"], { env: process.env, windowsHide: true, stdio: "inherit" });
      await mkdir(".local", { recursive: true }); await writeFile(".local/motion-qa-ready.json", JSON.stringify({ pid, user: "motion-qa", password: "motion-fixture-123" }));
      console.log("QA aislado en puerto 3000: usuario motion-qa. Crear .local/motion-qa.stop al terminar.");
      const stopFile = join(".local", `${name}.stop`); console.log(`Finalizar QA: ${stopFile}`);
      while (!await stat(stopFile).then(() => true).catch(() => false)) await wait(500);
    }
  } finally {
    if (server?.pid) {
      if (process.platform === "win32") execFileSync("taskkill", ["/PID", String(server.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" }); else server.kill();
    }
    await schema.end(); await getPrisma().$disconnect();
    if (created) await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`);
    await admin.end();
    for (const key of Object.keys(process.env)) if (!Object.hasOwn(previous, key)) delete process.env[key];
    Object.assign(process.env, previous);
    assert.ok(resolve(root).startsWith(resolve(tmpdir())) && root.includes("delta-motion-test-"));
    await rm(root, { recursive: true, force: true });
  }
});
