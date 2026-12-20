import "dotenv/config";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import pg from "pg";
import { getPrisma } from "@/lib/prisma";
import { readDatabaseUrl } from "@/server/config/environment";
import { createJobInput } from "@/server/domain/job";
import { assertReviewedOperations, finishCostOperation, finishOperation, reserveCostOperation, reserveOperation, voiceRate } from "@/server/repository/accounting.repository";
import { createProject } from "@/server/services/project.service";
import { enqueueJob } from "@/server/services/job.service";
import { projectCosts } from "@/server/services/accounting.service";

test("genera sin tarifa manual ni límite y calcula un único total con operaciones confirmadas", { timeout: 90_000 }, async () => {
  const original = { database: process.env.DATABASE_URL, provider: process.env.STUDIO_PROVIDER_MODE };
  const connection = new URL(readDatabaseUrl(original.database));
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(connection.hostname));
  const databaseName = `delta_cost_test_${randomBytes(8).toString("hex")}`;
  assert.match(databaseName, /^delta_cost_test_[a-f0-9]{16}$/);
  const administration = new URL(connection);
  administration.pathname = "/postgres";
  connection.pathname = `/${databaseName}`;
  const admin = new pg.Client({ connectionString: administration.href });
  const schema = new pg.Client({ connectionString: connection.href });
  let created = false;
  let opened = false;
  await admin.connect();
  try {
    await admin.query(`CREATE DATABASE "${databaseName}"`);
    created = true;
    await schema.connect();
    const migrations = await readdir("prisma/migrations", { withFileTypes: true });
    for (const entry of migrations.filter((entry) => entry.isDirectory()).sort((left, right) => left.name.localeCompare(right.name))) {
      await schema.query(await readFile(join("prisma/migrations", entry.name, "migration.sql"), "utf8"));
    }
    process.env.DATABASE_URL = connection.href;
    process.env.STUDIO_PROVIDER_MODE = "fixture";
    const database = getPrisma();
    opened = true;
    const user = await database.user.create({ data: { username: "cost-test", passwordHash: "synthetic-only", studio: { create: {} } }, include: { studio: true } });
    assert.ok(user.studio);
    const studioId = user.studio.id;
    const createdProject = await createProject(studioId, {
      nombre: "Video sin configuración de costos", material: "Un recorrido por la historia de las herramientas compartidas entre los vecinos de un barrio.",
      duracion_objetivo_s: 30, modelo: "gpt-6-luna", esfuerzo: "low",
    });
    const project = await database.project.findFirstOrThrow({ where: { studioId, publicId: createdProject.proyecto.id } });
    await database.project.update({ where: { id: project.id }, data: { budgetUsd: "0" } });
    const queued = await enqueueJob(studioId, createJobInput.parse({ proyecto: project.publicId }));
    const job = await database.job.findUniqueOrThrow({ where: { id: queued.trabajo_id } });
    assert.equal(job.state, "queued", "Un presupuesto histórico en cero no bloquea la generación.");
    assert.equal(await database.studioTariff.count({ where: { studioId } }), 0);
    const leaseId = randomUUID();
    await database.job.update({ where: { id: job.id }, data: { state: "running", attempt: 1, leaseId, leaseUntil: new Date(Date.now() + 60_000) } });
    const claim = { id: job.id, studioId, leaseId };
    const receipt = { synthetic: true };
    const voice = await reserveOperation(claim, "voice:test", voiceRate(), 750, false, "sonic-3.6");
    assert.equal(voice.amount, "0.03750000");
    await finishOperation(claim, "voice:test", "sonic-3.6", 750, false, receipt);
    await finishOperation(claim, "voice:test", "sonic-3.6", 750, false, receipt);
    const reused = await reserveOperation(claim, "voice:test", voiceRate(), 750, false, "sonic-3.6");
    assert.deepEqual(reused.receipt, receipt, "Reutilizar audio no agrega otro cargo.");
    await reserveCostOperation(claim, "image:test", "0.018", false, { provider: "openrouter", model: "seedream", step: "assets", unit: "scene", characters: 0 });
    await finishCostOperation(claim, "image:test", { provider: "openrouter", model: "seedream", step: "assets", unit: "scene", characters: 0, simulated: false, receipt, amount: "0.021" });
    await reserveOperation(claim, "voice:simulated", voiceRate(), 200, true, "sonic-3.6");
    await finishOperation(claim, "voice:simulated", "sonic-3.6", 200, true, receipt);
    const costs = await projectCosts(studioId, project.publicId);
    assert.equal(costs.total_usd, 0.0585, "Usa el importe informado por imágenes y la referencia automática de voz.");
    assert.equal(costs.total_simulado_usd, 0.01, "El consumo simulado no se suma a los cargos reales.");
    assert.ok(costs.aproximado);
    assert.equal(costs.presupuesto_usd, null);
    assert.equal(costs.disponible_usd, null);
    await assert.rejects(projectCosts("another-studio", project.publicId));
    await database.jobOperation.update({ where: { jobId_key: { jobId: job.id, key: "voice:test" } }, data: { state: "uncertain" } });
    await assert.rejects(assertReviewedOperations(database, project.id), /pendiente de revisión/);
  } finally {
    await schema.end();
    if (opened) await getPrisma().$disconnect();
    if (created) {
      await admin.query(`DROP DATABASE "${databaseName}" WITH (FORCE)`);
    }
    await admin.end();
    if (original.database) process.env.DATABASE_URL = original.database;
    else delete process.env.DATABASE_URL;
    if (original.provider) process.env.STUDIO_PROVIDER_MODE = original.provider;
    else delete process.env.STUDIO_PROVIDER_MODE;
  }
});
