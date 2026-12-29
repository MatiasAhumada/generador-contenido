import "dotenv/config";
import { editorialTotalQuote } from "@/server/services/editorial-total-quote.service";
import { spendingSignature, assertPurchase } from "@/server/domain/production-spending";
import { defaultVoice } from "@/schemas/speech.schema";
import { voiceCost } from "@/server/domain/money";
import { fixtureVoiceRates } from "@/constants/production-cost.constant";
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

test("100 narraciones de 1200 caracteres con 20 % de repeticiones", () => {
  const characters = 100 * 1200 * 120 / 100;
  for (const [model, expected] of [["elevenlabs/eleven-v4-turbo", "5.76000000"], ["elevenlabs/eleven-v4", "11.52000000"]]) {
    const rate = fixtureVoiceRates.get(model);
    assert.ok(rate);
    assert.equal(voiceCost(rate, characters), expected);
  }
});

test("los cambios de estilo, modalidad y voz invalidan la autorización", () => {
  const config = { shorts: { modalidad: "local", style: "cartoon" } };
  const steps = [{ key: "voz", params: defaultVoice }];
  const signature = spendingSignature({ config, steps });
  assertPurchase({ config, steps }, signature, "voz");
  for (const changed of [
    { config: { shorts: { modalidad: "premium" } }, steps },
    { config: { shorts: { modalidad: "local", style: "minimal" } }, steps },
    { config, steps: [{ key: "voz", params: { ...defaultVoice, voz_openrouter: "george" } }] },
  ]) assert.throws(() => assertPurchase(changed, signature, "voz"), { code: "QUOTE_CHANGED" });
});

test("separa simulación, reserva por estudio y concilia una respuesta perdida una sola vez", { timeout: 90_000 }, async () => {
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
    assert.equal(costs.presupuesto_usd, "1.50000000");
    assert.equal(costs.disponible_usd, "1.49000000");
    const { rejectOperation, setTariff } = await import("@/server/repository/accounting.repository");
    const meta = { provider: "openrouter", model: "seedream", step: "assets", unit: "scene", characters: 0 };
    await assert.rejects(reserveCostOperation(claim, "unknown", null, false, meta), { code: "PRICE_UNKNOWN" });
    await assert.rejects(reserveCostOperation(claim, "over", "1.45", false, meta), { code: "SHORT_BUDGET_EXCEEDED" });
    await setTariff(studioId, { tts: { proveedor: "openrouter", modelo: "voice", usd_por_caracter: "0.002" } });
    await assert.rejects(reserveOperation(claim, "changed", "0.001", 10, false, "voice", "openrouter"), { code: "QUOTE_CHANGED" });
    const other = await createProject(studioId, {
      nombre: "Segundo video", material: "Una historia de las bibliotecas populares en el barrio y su comunidad.",
      duracion_objetivo_s: 30, modelo: "gpt-6-luna", esfuerzo: "low",
    });
    const second = await enqueueJob(studioId, createJobInput.parse({ proyecto: other.proyecto.id }));
    const claim2 = { id: second.trabajo_id, studioId, leaseId: randomUUID() };
    await database.job.update({ where: { id: claim2.id }, data: { state: "running", attempt: 1, leaseId: claim2.leaseId, leaseUntil: new Date(Date.now() + 60_000) } });
    const claims = [claim, claim2];
    const purchases = await Promise.allSettled(claims.map(c => reserveCostOperation(c, "concurrent", "0.80", false, meta)));
    assert.equal(purchases.filter(p => p.status === "fulfilled").length, 1);
    const failure = purchases.find(p => p.status === "rejected");
    assert.equal(failure?.reason.code, "DAILY_BUDGET_EXCEEDED");
    const winner = claims[purchases.findIndex(p => p.status === "fulfilled")];
    await rejectOperation(winner, "concurrent");
    await reserveCostOperation(claim, "lost", "0.80", false, meta);
    await database.jobOperation.update({ where: { jobId_key: { jobId: claim.id, key: "lost" } }, data: { state: "uncertain" } });
    await assert.rejects(reserveCostOperation(claim, "different", "0.01", false, meta), { code: "PROVIDER_UNCERTAIN" });
    const { resolveOperation } = await import("@/server/services/operation-review.service");
    await database.job.update({ where: { id: claim.id }, data: { state: "review" } });
    const evidence = { resultado: "cargo_confirmado", monto_usd: "0.72", evidencia: "Comprobante de prueba" };
    await resolveOperation(studioId, claim.id, "lost", user.id, evidence);
    assert.equal((await resolveOperation(studioId, claim.id, "lost", user.id, evidence)).repetida, true);
    const { projectBudgetView } = await import("@/server/repository/project-budget");
    const balance = await database.$transaction(db => projectBudgetView(db, project.id, false));
    assert.equal(balance.premiumVisual, "0.74100000");
    assert.equal(balance.openRouterVoice, "0.00000000");
    assert.equal(balance.actual, "0.74100000");
    assert.equal(balance.estimated, "0.85550000");
    assert.equal(balance.reserved, "0.00000000");
    assert.equal(balance.pending, false);
    const { globalCosts } = await import("@/server/services/accounting.service");
    const batch = await globalCosts(studioId, 0, [project.publicId, other.proyecto.id]);
    assert.equal(batch.usd, 0.7785);
    const local = await database.project.findFirstOrThrow({ where: { studioId, publicId: other.proyecto.id } });
    await database.project.update({ where: { id: local.id }, data: {
      config: { shorts: { modalidad: "local", style: "cartoon" }, voz_automatica: defaultVoice },
    } });
    await database.stepState.updateMany({ where: { projectId: local.id, key: "guion" },
      data: { outputs: { bloques: [{ texto: "🎙".repeat(1200) }] } } });
    await database.stepState.updateMany({ where: { projectId: local.id, key: "voz" }, data: { params: defaultVoice } });
    const unexpected = async (): Promise<never> => assert.fail("Se consultó un proveedor visual en local");
    const quote = () => editorialTotalQuote(studioId, local.publicId, { image: unexpected, video: unexpected });
    const estimate = await quote();
    assert.equal(estimate.canProceed, true);
    assert.equal(estimate.voiceUsd, "0.04800000");
    assert.equal(estimate.totalUsd, estimate.voiceUsd);
    assert.equal(estimate.imagesUsd, "0.00000000");
    assert.equal(estimate.clipsUsd, "0.00000000");
    assert.equal(estimate.budget.codex, "quota");
    assert.equal(estimate.budget.localOperatingUsd, null);
    await assert.rejects(reserveCostOperation(claim2, "local-image", "0.01", true, meta), { code: "LOCAL_VISUAL_DISABLED" });
    await assert.rejects(reserveOperation(claim2, "stale", "0.00004", 10, true, defaultVoice.modelo_openrouter, "openrouter"), { code: "QUOTE_CHANGED" });
    const priorPayload = await database.job.findUniqueOrThrow({ where: { id: claim2.id } });
    const { asJsonObject } = await import("@/server/domain/json");
    await database.job.update({ where: { id: claim2.id }, data: {
      payload: { ...asJsonObject(priorPayload.payload), spendingSignature: estimate.revision },
    } });
    const reserveVoice = () => reserveOperation(claim2, "local-voice", "0.00004", 1200, true, defaultVoice.modelo_openrouter, "openrouter");
    await reserveVoice();
    const held = await quote();
    assert.equal(held.budget.reserved, "0.04800000");
    assert.equal(held.budget.openRouterVoice, "0.04800000");
    assert.equal(held.budget.premiumVisual, "0.00000000");
    assert.equal(held.canProceed, false);
    await rejectOperation(claim2, "local-voice");
    assert.equal((await quote()).budget.available, estimate.budget.available);
    await database.project.update({ where: { id: local.id }, data: { budgetUsd: "0.01" } });
    assert.equal((await quote()).canProceed, false);
    process.env.STUDIO_PROVIDER_MODE = "live";
    await assert.rejects(setTariff(studioId, { tts: { modelo: defaultVoice.modelo_openrouter } }));
    await setTariff(studioId, { tts: { modelo: defaultVoice.modelo_openrouter, usd_por_caracter: null } });
    const unknown = await quote();
    assert.equal(unknown.totalUsd, null);
    assert.equal(unknown.canProceed, false);
    await setTariff(studioId, { tts: { usd_por_caracter: "0.00008" } });
    const priced = await quote();
    assert.equal(priced.voiceUsd, "0.09600000");
    assert.equal(priced.canProceed, false);
    process.env.STUDIO_PROVIDER_MODE = "fixture";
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
