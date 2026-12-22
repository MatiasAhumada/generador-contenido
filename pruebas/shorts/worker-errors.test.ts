import "dotenv/config";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import pg from "pg";
import { z } from "zod";
import { defaultVoice } from "@/schemas/speech.schema";
import { setTariff } from "@/server/repository/accounting.repository";
import { getPrisma } from "@/lib/prisma";
import { readDatabaseUrl } from "@/server/config/environment";
import { chainInput, createJobInput, viewJob } from "@/server/domain/job";
import { fixtureShortPlan } from "@/server/domain/short";
import { asJsonObject } from "@/server/domain/json";
import { ApiError } from "@/server/errors/api-error";
import { publicJobFailure, jobDiagnostic } from "@/server/errors/job-diagnostic";
import { createProject, editStep, getProject } from "@/server/services/project.service";
import { chainSteps, enqueueJob, planJob } from "@/server/services/job.service";
import { cancelJob, claimJob } from "@/server/repository/job.repository";
import { executeJob } from "@/server/worker/queue";

test("los diagnósticos conservan códigos tipados y omiten mensajes, valores y rutas de datos ajenos", () => {
  const privateText = "synthetic-private-token-never-public";
  const typed = new ApiError(503, "PRIVATE_PROVIDER_ERROR", privateText);
  assert.equal(publicJobFailure(typed, "guion", "run").code, "PRIVATE_PROVIDER_ERROR");
  assert.ok(!publicJobFailure(typed, "guion", "run").message.includes(privateText));
  const parsed = z.object({ bloques: z.array(z.object({ texto: z.string() })) }).safeParse({ bloques: [{ texto: { privateText } }] });
  assert.ok(!parsed.success);
  const diagnostic = jobDiagnostic(parsed.error, "job-test", "guion", "run");
  assert.equal(diagnostic.category, "validation");
  assert.deepEqual(diagnostic.causes[0].issues[0].path, ["bloques", "0", "texto"]);
  assert.ok(!JSON.stringify(diagnostic).includes(privateText));
  const internal = jobDiagnostic(new Error(privateText), "job-test", "guion", "publish");
  assert.equal(internal.category, "persistence");
  assert.ok(!JSON.stringify(internal).includes(privateText));
});

test("la entrada de Shorts conserva etapa y diagnóstico de proveedor, JSON y validación sin ejecutar voz ni imágenes", { timeout: 90_000 }, async () => {
  const previous = { ...process.env };
  const root = await mkdtemp(join(tmpdir(), "delta-short-errors-"));
  const connection = new URL(readDatabaseUrl(process.env.DATABASE_URL));
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(connection.hostname));
  const name = `delta_error_test_${randomBytes(8).toString("hex")}`;
  assert.match(name, /^delta_error_test_[a-f0-9]{16}$/);
  const administration = new URL(connection);
  administration.pathname = "/postgres";
  connection.pathname = `/${name}`;
  const admin = new pg.Client({ connectionString: administration.href });
  const schema = new pg.Client({ connectionString: connection.href });
  let created = false;
  let opened = false;
  await admin.connect();
  try {
    await admin.query(`CREATE DATABASE "${name}"`); created = true;
    await schema.connect();
    const entries = await readdir("prisma/migrations", { withFileTypes: true });
    for (const entry of entries.filter((entry) => entry.isDirectory()).sort((left, right) => left.name.localeCompare(right.name))) {
      await schema.query(await readFile(join("prisma/migrations", entry.name, "migration.sql"), "utf8"));
    }
    Object.assign(process.env, { DATABASE_URL: connection.href, STUDIO_PROVIDER_MODE: "live", STUDIO_MEDIA_ROOT: join(root, "media"),
      STUDIO_DIAGNOSTIC_ROOT: join(root, "diagnostics"), STUDIO_CODEX_HOME_ROOT: join(root, "codex"),
      STUDIO_PROVIDER_ACCOUNTS: "{}", STUDIO_CODEX_BINARY: resolve("pruebas/shorts/fake-codex-errors.mjs") });
    const database = getPrisma(); opened = true;
    const user = await database.user.create({ data: { username: "short-error-test", passwordHash: "synthetic-only", studio: { create: {} } }, include: { studio: true } });
    assert.ok(user.studio);
    const studioId = user.studio.id;
    const home = join(root, "codex", studioId);
    await mkdir(home, { recursive: true });
    const validPlan = fixtureShortPlan("Historia sintética del barrio", { version: 1, duration: 30, style: "editorial" });
    validPlan.investigacion.simulada = false;
    validPlan.investigacion.fuentes = [{ titulo: "Fixture A", url: "https://example.com/a", aporte: "Fuente sintética de prueba." }, { titulo: "Fixture B", url: "https://example.org/b", aporte: "Fuente sintética de prueba." }];
    await writeFile(join(home, "valid-plan.json"), JSON.stringify(validPlan));
    const settings = { leaseMs: 60_000, heartbeatMs: 10_000, pollMs: 100, fixtureDelayMs: 0 };
    for (const scenario of [{ mode: "schema-rejected", code: "CODEX_SCHEMA_REJECTED", category: "provider" }, { mode: "schema", code: "SHORT_PLAN_INVALID", category: "validation" }, { mode: "provider", code: "CODEX_FAILED", category: "provider" }, { mode: "json", code: "CODEX_INVALID_RESPONSE", category: "provider" }, { mode: "camera", code: "SHORT_PLAN_INVALID", category: "validation" }]) {
      await writeFile(join(home, "failure-mode"), scenario.mode);
      const createdProject = await createProject(studioId, { nombre: `Error short ${scenario.mode}`, material: "Una historia de treinta segundos para probar el diagnóstico de errores sin proveedores reales.", duracion_objetivo_s: 30,
        modelo: "gpt-6-luna", esfuerzo: "medium", config: { shorts: { version: 1, duration: 30, style: "editorial" } } });
      const queued = await enqueueJob(studioId, createJobInput.parse({ proyecto: createdProject.proyecto.id, opciones: { selected: ["ingesta", "brief", "guion"] } }));
      const claim = await claimJob(settings.leaseMs);
      assert.ok(claim); assert.equal(claim.id, queued.trabajo_id);
      await executeJob(claim, settings, new AbortController().signal);
      const job = await database.job.findUniqueOrThrow({ where: { id: claim.id } });
      assert.equal(job.state, "failed"); assert.equal(job.errorCode, scenario.code); assert.equal(job.phase, "guion");
      assert.ok(job.message.includes("guion"));
      const publicData = JSON.stringify(viewJob(job));
      const saved = await readFile(join(root, "diagnostics", `${job.id}.jsonl`), "utf8");
      const diagnostic = z.object({ jobId: z.string(), stage: z.string(), phase: z.string(), category: z.string() }).parse(JSON.parse(saved.trim()));
      assert.equal(diagnostic.jobId, job.id); assert.equal(diagnostic.stage, "guion"); assert.equal(diagnostic.phase, "run"); assert.equal(diagnostic.category, scenario.category);
      assert.ok(!saved.includes("synthetic-private-token-never-public")); assert.ok(!publicData.includes("causes")); assert.ok(!publicData.includes("synthetic-private-token-never-public"));
      const stages = await database.stepState.findMany({ where: { projectId: job.projectId ?? "" }, select: { key: true, activeNumber: true } });
      assert.ok(stages.find((entry) => entry.key === "ingesta")?.activeNumber);
      assert.ok(stages.find((entry) => entry.key === "brief")?.activeNumber);
      assert.ok(!stages.find((entry) => entry.key === "guion")?.activeNumber);
      assert.equal(await database.jobOperation.count({ where: { jobId: job.id } }), 0);
    }
    await writeFile(join(home, "failure-mode"), "valid");
    const createdProject = await createProject(studioId, { nombre: "Reutilizar guion validado", material: "Un material sintético que permite probar que continuar la producción no regenera el guion vigente.",
      duracion_objetivo_s: 30, modelo: "gpt-6-luna", esfuerzo: "medium", config: { shorts: { version: 1, duration: 30, style: "editorial" } } });
    const pid = createdProject.proyecto.id;
    const first = await enqueueJob(studioId, createJobInput.parse({ proyecto: pid, opciones: { selected: ["guion"] } }));
    const firstClaim = await claimJob(settings.leaseMs); assert.ok(firstClaim); assert.equal(firstClaim.id, first.trabajo_id);
    await executeJob(firstClaim, settings, new AbortController().signal);
    assert.equal((await database.job.findUniqueOrThrow({ where: { id: firstClaim.id } })).state, "succeeded");
    const current = await getProject(studioId, pid);
    const script = current.pasos.find((step) => step.id === "guion"); assert.ok(script);
    const originalOutput = JSON.stringify(script.salidas);
    const unchanged = await editStep(studioId, pid, "guion", { params: { modelo: "gpt-6-luna", esfuerzo: "medium", guion_propio: false, prompt_general: "" } });
    assert.equal(unchanged.cambiado, false, "Guardar valores por defecto no invalida el guion.");
    const project = await database.project.findFirstOrThrow({ where: { studioId, publicId: pid } });
    const state = await database.stepState.findFirstOrThrow({ where: { projectId: project.id, key: "guion" } });
    await database.stepState.update({ where: { id: state.id }, data: { params: { ...asJsonObject(state.params), guion_propio: false, prompt_general: "" } } });
    const repairedView = await getProject(studioId, pid);
    assert.equal(repairedView.pasos.find((step) => step.id === "guion")?.estado, "listo", "Los valores neutros históricos se comparan contra la versión activa.");
    assert.equal(JSON.stringify(repairedView.pasos.find((step) => step.id === "guion")?.salidas), originalOutput);
    function command(tanda: "video" | "voz" | "guion", modo = "pendientes") {
      const input = chainInput.parse({ tanda, modo });
      return createJobInput.parse({ proyecto: pid, opciones: { selected: chainSteps(input), mode: input.modo } });
    }
    const remaining = ["voz", "revision_audio", "assets", "callouts", "render"];
    assert.deepEqual((await planJob(studioId, command("video"))).pasos, remaining);
    assert.deepEqual((await planJob(studioId, command("voz"))).pasos, ["voz", "revision_audio"]);
    assert.deepEqual((await planJob(studioId, command("guion"))).pasos, []);
    assert.ok((await planJob(studioId, command("video", "todo"))).pasos.includes("guion"), "Volver a generar explícitamente sigue incluyendo el guion.");
    await assert.rejects(enqueueJob(studioId, command("video")), { code: "PRICE_UNKNOWN" });
    await setTariff(studioId, { tts: {
      proveedor: defaultVoice.proveedor, modelo: defaultVoice.modelo_openrouter, usd_por_caracter: "0.00004",
    } });
    const continued = await enqueueJob(studioId, command("video"));
    assert.deepEqual((await database.job.findUniqueOrThrow({ where: { id: continued.trabajo_id } })).steps, remaining);
    await cancelJob(studioId, continued.trabajo_id);
    const regenerate = await enqueueJob(studioId, createJobInput.parse({ proyecto: pid, opciones: { selected: ["guion"], mode: "todo" } }));
    const nextClaim = await claimJob(settings.leaseMs); assert.ok(nextClaim); assert.equal(nextClaim.id, regenerate.trabajo_id);
    await executeJob(nextClaim, settings, new AbortController().signal);
    assert.equal((await getProject(studioId, pid)).pasos.find((step) => step.id === "guion")?.version, 2);
    assert.deepEqual((await planJob(studioId, command("video"))).pasos, remaining, "La regeneración explícita publica una firma estable.");
    const beforeFailure = JSON.stringify((await getProject(studioId, pid)).pasos.find((step) => step.id === "guion")?.salidas);
    await writeFile(join(home, "failure-mode"), "camera");
    const invalidRegeneration = await enqueueJob(studioId, createJobInput.parse({ proyecto: pid, opciones: { selected: ["guion"], mode: "todo" } }));
    const invalidClaim = await claimJob(settings.leaseMs); assert.ok(invalidClaim); assert.equal(invalidClaim.id, invalidRegeneration.trabajo_id);
    await executeJob(invalidClaim, settings, new AbortController().signal);
    assert.equal((await database.job.findUniqueOrThrow({ where: { id: invalidClaim.id } })).errorCode, "SHORT_PLAN_INVALID");
    const afterFailure = (await getProject(studioId, pid)).pasos.find((step) => step.id === "guion");
    assert.ok(afterFailure); assert.equal(afterFailure.version, 2); assert.equal(afterFailure.estado, "listo");
    assert.equal(JSON.stringify(afterFailure.salidas), beforeFailure, "Las cámaras inválidas no reemplazan el guion válido anterior.");
    assert.deepEqual((await planJob(studioId, command("video"))).pasos, remaining);
    const changed = await editStep(studioId, pid, "guion", { params: { prompt_general: "Cambiar el enfoque del guion" } });
    assert.equal(changed.estado, "obsoleto");
    assert.ok((await planJob(studioId, command("video"))).pasos.includes("guion"));
    const reverted = await editStep(studioId, pid, "guion", { params: { prompt_general: "" } });
    assert.equal(reverted.estado, "listo");
    assert.equal((await editStep(studioId, pid, "guion", { params: { guion_propio: true } })).estado, "obsoleto");
    assert.equal((await editStep(studioId, pid, "guion", { params: { guion_propio: false } })).estado, "listo");
    assert.equal((await editStep(studioId, pid, "guion", { params: { modelo: "gpt-6.2-sol" } })).estado, "obsoleto");
    assert.equal((await editStep(studioId, pid, "guion", { params: { modelo: "gpt-6-luna" } })).estado, "listo");
    await editStep(studioId, pid, "brief", { params: { duracion_objetivo_s: 45 } });
    assert.ok((await planJob(studioId, command("video"))).pasos.includes("guion"), "Un cambio real en las dependencias invalida el guion.");
    assert.equal(await database.jobOperation.count({ where: { job: { projectId: project.id } } }), 0);
  } finally {
    await schema.end(); if (opened) await getPrisma().$disconnect();
    if (created) await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`);
    await admin.end();
    for (const key of ["DATABASE_URL", "STUDIO_PROVIDER_MODE", "STUDIO_MEDIA_ROOT", "STUDIO_DIAGNOSTIC_ROOT", "STUDIO_CODEX_HOME_ROOT", "STUDIO_PROVIDER_ACCOUNTS", "STUDIO_CODEX_BINARY"]) {
      if (previous[key]) process.env[key] = previous[key]; else delete process.env[key];
    }
    assert.ok(resolve(root).startsWith(resolve(tmpdir())) && root.includes("delta-short-errors-"));
    await rm(root, { recursive: true, force: true });
  }
});
