import { setTimeout as delay } from "node:timers/promises";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { z } from "zod";
import { getPrisma } from "@/lib/prisma";
import { readDatabaseUrl } from "@/server/config/environment";
import { createJobInput, jobPayload } from "@/server/domain/job";
import { projectSlug } from "@/server/domain/project-input";
import { findProject } from "@/server/repository/project.repository";
import { appendEvent, insertJob, listStudioJobs } from "@/server/repository/job.repository";
import { writeStudio } from "@/server/repository/studio.repository";
import { createProject } from "@/server/services/project.service";
import { enqueueJob, jobInfo } from "@/server/services/job.service";
import { ensureQaAccount } from "../fixtures/account";

export const DELIVERY_ACCOUNT = { username: "qa-delivery", displayName: "Producción de prueba QA", password: "clave sintética entregas Nº5!" };
export const DELIVERY_PROJECTS = { main: "Estreno de barrio · Fase 5", missing: "Sin exportación · QA fase 5", expired: "Entrega vencida · QA fase 5", failed: "Recuperación del guion · QA fase 5", review: "Revisión de producción · QA fase 5" };

function requireQa() {
  const connection = new URL(readDatabaseUrl(process.env.DATABASE_URL));
  if (!["localhost", "127.0.0.1", "[::1]"].includes(connection.hostname) || !/^\/delta_frontend_qa(?:_[a-z0-9_]+)?$/.test(connection.pathname) || process.env.STUDIO_PROVIDER_MODE !== "fixture") throw new Error("Usá exclusivamente la base local de QA y los proveedores simulados.");
  return connection;
}

async function waitForJob(studioId: string, id: string) {
  const deadline = Date.now() + 180_000;
  while (Date.now() < deadline) {
    const job = await jobInfo(studioId, id);
    if (!["queued", "running"].includes(job.state)) return job;
    await delay(300);
  }
  throw new Error("La preparación requiere un worker activo.");
}

export async function setQaExportExpiry(projectKey: string, seconds: number) {
  requireQa();
  const studio = await getPrisma().user.findUniqueOrThrow({ where: { username: DELIVERY_ACCOUNT.username }, select: { studio: { select: { id: true } } } });
  if (!studio.studio) throw new Error("Falta el estudio de entregas de QA.");
  const project = await findProject(studio.studio.id, projectKey);
  const render = project?.steps.find((step) => step.key === "render");
  if (!project || !render?.activeNumber) throw new Error("El proyecto de QA todavía no tiene una exportación.");
  const offset = z.number().int().min(-3600).max(3600).parse(seconds);
  const result = await getPrisma().export.updateMany({ where: { projectId: project.id, version: render.activeNumber }, data: { expiresAt: new Date(Date.now() + offset * 1000) } });
  if (!result.count) throw new Error("No se encontró la exportación de QA.");
}

export async function prepareDelivery() {
  const connection = requireQa();
  const database = getPrisma();
  try {
    const studio = await ensureQaAccount(DELIVERY_ACCOUNT);
    for (const name of Object.values(DELIVERY_PROJECTS)) {
      const key = projectSlug(name);
      if (!await findProject(studio.id, key)) await createProject(studio.id, { nombre: name, material: "Un grupo de vecinas comparte herramientas y aprende a reparar bicicletas en el taller del barrio.", duracion_objetivo_s: 10, formato: "vertical", config: { qa_seed: "frontend-fase5" } });
    }
    const expiredKey = projectSlug(DELIVERY_PROJECTS.expired);
    const expired = await findProject(studio.id, expiredKey);
    if (!expired?.steps.find((step) => step.key === "render")?.activeNumber) {
      const queued = await enqueueJob(studio.id, createJobInput.parse({ proyecto: expiredKey, tipo: "pipeline", opciones: { selected: ["render"] } }));
      const job = await waitForJob(studio.id, queued.trabajo_id);
      if (job.state !== "succeeded") throw new Error("No se pudo generar la exportación de QA.");
      await setQaExportExpiry(expiredKey, -1);
    }
    const failedKey = projectSlug(DELIVERY_PROJECTS.failed);
    let history = await listStudioJobs(studio.id, failedKey);
    if (!history.some((job) => job.state === "failed")) {
      const script = await enqueueJob(studio.id, createJobInput.parse({ proyecto: failedKey, tipo: "pipeline", opciones: { selected: ["guion"] } }));
      if ((await waitForJob(studio.id, script.trabajo_id)).state !== "succeeded") throw new Error("No se pudo preparar el guion de QA.");
      const failed = await enqueueJob(studio.id, createJobInput.parse({ proyecto: failedKey, tipo: "rewrite", opciones: { blocks: ["B999"], note: "Prueba de bloque inexistente." } }));
      if ((await waitForJob(studio.id, failed.trabajo_id)).state !== "failed") throw new Error("No se reprodujo el fallo controlado.");
    }
    const reviewKey = projectSlug(DELIVERY_PROJECTS.review);
    history = await listStudioJobs(studio.id, reviewKey);
    if (!history.some((job) => job.state === "review")) {
      const project = await findProject(studio.id, reviewKey);
      if (!project) throw new Error("Falta el proyecto de revisión.");
      const payload = jobPayload.parse({ providerMode: "fixture", adjustment: { model: "gpt-6.1-sol", effort: "high" }, effectiveVoice: {}, title: project.name, estimatedUsd: "0", rateUsd: "0", stageMs: [1000] });
      await writeStudio(studio.id, async (transaction) => {
        const job = await insertJob(transaction, { studioId: studio.id, projectId: project.id, projectKey: project.publicId, kind: "pipeline", payload, steps: ["render"], state: "review", phase: "render", progress: 4000, endedAt: new Date(), estimatedMs: 1000, inputHash: "frontend-fase5-review", message: "Fixture de revisión: resultado pendiente de confirmar." });
        await appendEvent(transaction, job, "fin");
      });
    }
    const summary = { usuario: DELIVERY_ACCOUNT.username, proyectos: Object.fromEntries(Object.entries(DELIVERY_PROJECTS).map(([key, name]) => [key, projectSlug(name)])), trabajos: (await listStudioJobs(studio.id)).map((job) => ({ id: job.id, proyecto: job.projectKey, estado: job.state })) };
    const directory = resolve(".local", "frontend-qa", connection.pathname.slice(1));
    await mkdir(directory, { recursive: true });
    await writeFile(resolve(directory, "fase5-fixture.json"), JSON.stringify(summary, null, 2));
    console.log(JSON.stringify(summary));
  } finally { await database.$disconnect(); }
}
