import "dotenv/config";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash, randomBytes } from "node:crypto";
import { mkdtemp, readdir, readFile, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import pg from "pg";
import { getPrisma } from "@/lib/prisma";
import { readDatabaseUrl } from "@/server/config/environment";
import { hashPassword } from "@/server/security/legacy-password";
import { editProviderKeys } from "@/server/services/provider.service";
import { changeShortSetup } from "@/server/services/short-setup.service";
import { createShort } from "@/server/services/short.service";
import { createJobInput } from "@/server/domain/job";
import { enqueueJob } from "@/server/services/job.service";
import { claimJob } from "@/server/repository/job.repository";
import { executeJob } from "@/server/worker/queue";
import { findProject } from "@/server/repository/project.repository";
import { asJsonObject } from "@/server/domain/json";

test("el alta de Short Studio prepara escenas Three.js con proveedores simulados", { timeout: 180_000 }, async () => {
  const previous = { ...process.env }; const root = await mkdtemp(join(tmpdir(), "delta-three-flow-"));
  const url = new URL(readDatabaseUrl(process.env.DATABASE_URL));
  assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(url.hostname));
  const name = `delta_three_test_${randomBytes(8).toString("hex")}`;
  const adminUrl = new URL(url); adminUrl.pathname = "/postgres"; url.pathname = `/${name}`;
  const admin = new pg.Client({ connectionString: adminUrl.href }); const schema = new pg.Client({ connectionString: url.href });
  let created = false;
  await admin.connect();
  try {
    await admin.query(`CREATE DATABASE "${name}"`); created = true; await schema.connect();
    for (const entry of (await readdir("prisma/migrations", { withFileTypes: true })).filter(row => row.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
      await schema.query(await readFile(join("prisma/migrations", entry.name, "migration.sql"), "utf8"));
    }
    Object.assign(process.env, { DATABASE_URL: url.href, STUDIO_PROVIDER_MODE: "fixture", STUDIO_MEDIA_ROOT: join(root, "media"), STUDIO_EXPORT_ROOT: join(root, "exports"),
      STUDIO_DIAGNOSTIC_ROOT: join(root, "diagnostics"), STUDIO_SECRET_KEY: randomBytes(32).toString("base64"), STUDIO_PROVIDER_ACCOUNTS: "{}",
      STUDIO_FIXTURE_DELAY_MS: "0", R2_ENDPOINT: "", R2_ACCESS_KEY_ID: "", R2_SECRET_ACCESS_KEY: "", R2_BUCKET_NAME: "" });
    const db = getPrisma();
    const user = await db.user.create({ data: { username: "three-fixture", passwordHash: await hashPassword("fixture-only"), studio: { create: {} } }, include: { studio: true } });
    const studio = user.studio!.id;
    await editProviderKeys(studio, { cartesia: "fixture-only" });
    await changeShortSetup(studio, { accion: "completar_simulacion" }, new AbortController().signal);
    const idea = "Una persona entrega el último alfajor en un kiosco y alguien descubre la caja vacía";
    const made = await createShort(studio, { idea, duracion: 30, estilo: "3d", flujo_idea_v2: true, voz: { modo: "automatica" } });
    const pid = made.proyecto.id;
    const manual = await createShort(studio, { idea: `${idea}. Otra toma`, duracion: 30, estilo: "3d", flujo_idea_v2: true,
      voz: { modo: "manual", id: "22222222-2222-4222-8222-222222222222" } });
    const manualProject = await findProject(studio, manual.proyecto.id); assert.ok(manualProject);
    assert.equal(asJsonObject(asJsonObject(manualProject.config).voz_automatica).voz_nombre, "Felipe");
    assert.equal(asJsonObject(manualProject.steps.find(step => step.key === "voz")?.params).voz_id, "22222222-2222-4222-8222-222222222222");
    const command = createJobInput.parse({ proyecto: pid, tipo: "pipeline", opciones: { selected: ["ingesta", "brief", "guion", "voz", "revision_audio", "assets"], mode: "pendientes" } });
    const started = await enqueueJob(studio, command);
    const claim = await claimJob(120_000); assert.equal(claim?.id, started.trabajo_id);
    await executeJob(claim!, { leaseMs: 120_000, heartbeatMs: 10_000, pollMs: 100, fixtureDelayMs: 0 }, new AbortController().signal);
    const finished = await db.job.findUniqueOrThrow({ where: { id: claim!.id } });
    assert.equal(finished.state, "succeeded", `${finished.phase}: ${finished.errorCode} ${finished.message}`);
    const project = await findProject(studio, pid); assert.ok(project);
    assert.equal(asJsonObject(project.config).motor_3d, true);
    const chosen = asJsonObject(asJsonObject(project.config).voz_automatica);
    assert.equal(chosen.voz_nombre, "Micaela");
    const voice = asJsonObject(project.steps.find(step => step.key === "voz")?.outputs);
    const controls = asJsonObject(voice.controles);
    assert.equal(controls.voz_id, chosen.voz_id);
    const sections = voice.secciones as { id: string; dirigida: boolean; direccion: { intencion: string; frases: { texto: string }[] } }[];
    assert.ok(sections.every(section => section.dirigida && section.direccion.frases.length > 0));
    const first = sections[0];
    const operation = `voice:${first.id}-F1:${createHash("sha256").update(JSON.stringify({ text: first.direccion.frases[0].texto,
      modelo: controls.modelo, voz: chosen.voz_id, velocidad: controls.velocidad, idioma: controls.idioma })).digest("hex")}`;
    assert.ok(await db.jobOperation.findUnique({ where: { jobId_key: { jobId: claim!.id, key: operation } } }), "Micaela y la primera frase dirigida llegan a la síntesis simulada");
    const scenes = asJsonObject(project.steps.find(step => step.key === "assets")?.outputs).escenas as { animacion: { motor?: string }; imagen?: string }[];
    assert.ok(scenes.length >= 2);
    assert.ok(scenes.every(scene => scene.animacion.motor === "three" && scene.imagen?.endsWith(".webp")));
    assert.equal(await db.costEvent.count({ where: { simulated: false } }), 0);
  } finally {
    await getPrisma().$disconnect(); await schema.end().catch(() => {});
    if (created) { assert.match(name, /^delta_three_test_[a-f0-9]{16}$/); await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`); }
    await admin.end();
    const target = await realpath(root); const parent = await realpath(tmpdir());
    assert.ok(target.startsWith(parent + sep)); await rm(target, { recursive: true, force: true });
    for (const key of Object.keys(process.env)) if (!(key in previous)) delete process.env[key]; Object.assign(process.env, previous);
  }
});
