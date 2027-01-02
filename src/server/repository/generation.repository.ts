import { stageRevision } from "@/server/worker/revision";
import { reviewPolicy } from "@/constants/final-review.constant";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { SIGNAL_FOR_MESSAGES } from "@/constants/jobs.constant";
import { asJsonObject, jsonObjectSchema, type JsonObject, type JsonValue } from "@/server/domain/json";
import { jobPayload, type ArtifactDraft, type JobClaim, type StageResult, type VerticalStep } from "@/server/domain/job";
import { publicProjectJson, signedProjectSteps } from "@/server/domain/project-view";
import { snapshot, restoreSnapshot, type SignedObject } from "@/server/domain/legacy-json";
import { pipelineSignatures } from "@/server/domain/pipeline";
import { StageFailure } from "@/server/errors/job-errors";
import { findProject, saveLiveUnits, saveProjectFields, saveStepFields, touchProject } from "@/server/repository/project.repository";
import { appendEvent, assertProjectIdle, requireLease, withLease } from "./job.repository";
import { writeStudio } from "./studio.repository";
import { registerExport } from "./export.repository";
import { cleanupRemoteMediaCopies } from "./media.repository";
import { saveMoodboardProposal } from "./moodboard.repository";
export async function loadGeneration(claim: JobClaim) {
  return withLease(claim, async (database, job) => {
    const project = await findProject(job.studioId, job.projectKey, database);
    if (!project || project.id !== job.projectId) throw new StageFailure("PROJECT_NOT_FOUND", "El proyecto ya no existe.");
    const payload = asJsonObject(job.payload);
    const revision = stageRevision(project, job);
    if (payload.stageCursor === job.cursor && payload.stageRevision !== revision) {
      throw new StageFailure("STAGE_CHANGED", "Las entradas de esta etapa cambiaron.");
    }
    if (payload.stageCursor !== job.cursor) {
      const updated = await database.job.update({ where: { id: job.id }, data: {
        payload: { ...payload, stageCursor: job.cursor, stageRevision: revision, stageStart: Date.now() },
      } });
      return { job: updated, project };
    }
    return { job, project };
  });
}
async function connectArtifacts(database: Prisma.TransactionClient, studioId: string, projectId: string, base: string, drafts: ArtifactDraft[], versionId?: string,
  attachToProject = true) {
  if (!drafts.length) return;
  const unique = [...new Map(drafts.map((file) => [file.checksum, file])).values()];
  await database.mediaArtifact.createMany({ data: unique.map((file) => ({ studioId, checksum: file.checksum,
    bytes: file.bytes, remoteKey: file.remoteKey, remoteBucket: file.remoteBucket })), skipDuplicates: true });
  for (const file of unique) {
    if (file.remoteKey) await database.mediaArtifact.updateMany({ where: { studioId, checksum: file.checksum, remoteKey: null },
      data: { remoteKey: file.remoteKey, remoteBucket: file.remoteBucket ?? null } });
  }
  const registered = await database.mediaArtifact.findMany({ where: { studioId, checksum: { in: unique.map((file) => file.checksum) } } });
  const artifacts = new Map(registered.map((row) => [row.checksum, row]));
  const links = drafts.map((file) => {
    const row = artifacts.get(file.checksum);
    if (!row || row.bytes !== file.bytes) throw new StageFailure("INVALID_ARTIFACT", "El recurso preparado no coincide con el archivo registrado.");
    return { artifactId: row.id, path: file.projectPath ?? `${base}/${file.name}` };
  });
  if (attachToProject) await database.projectArtifact.createMany({ data: links.map((link) => ({ projectId, ...link })), skipDuplicates: true });
  if (versionId) await database.versionArtifact.createMany({ data: links.map((link) => ({ versionId, ...link })) });
}
function outputLinks(outputs: JsonObject, files: ArtifactDraft[], base: string): JsonObject {
  const names = new Set(files.map((file) => file.name));
  function walk(value: JsonValue): JsonValue {
    if (Array.isArray(value)) return value.map(walk);
    if (value && Object.getPrototypeOf(value) === Object.prototype) {
      return Object.fromEntries(Object.entries(asJsonObject(value)).map(([key, entry]) => [key, walk(entry)]));
    }
    if (names.has(String(value))) return `${base}/${String(value)}`;
    return value;
  }
  return asJsonObject(walk(outputs));
}
export async function publishStage(claim: JobClaim, step: VerticalStep, result: StageResult, elapsedMs: number): Promise<void> {
  await writeStudio(claim.studioId, async (database) => {
    const job = await requireLease(database, claim);
    if (job.steps[job.cursor] !== step) throw new StageFailure("STAGE_CHANGED", "El progreso del trabajo cambió.");
    const project = await findProject(job.studioId, job.projectKey, database);
    if (!project || project.id !== job.projectId) throw new StageFailure("PROJECT_NOT_FOUND", "El proyecto ya no existe.");
    const payload = asJsonObject(job.payload);
    if (payload.stageCursor === job.cursor && payload.stageRevision !== stageRevision(project, job)) {
      throw new StageFailure("STAGE_CHANGED", "Las entradas de esta etapa cambiaron.");
    }
    const isEphemeral = ["preview", "voice-design", "style-guide", "catalog-design", "moodboard", "visual-proposal", "cast-frame"].includes(job.kind);
    let versionNumber: number | null = null;
    let output = result.outputs;
    const newPaths = new Set(project.files.map((file) => file.path));
    if (isEphemeral) {
      const base = `trabajos/${job.id}`;
      const libraryMoodboard = job.kind === "moodboard";
      await connectArtifacts(database, job.studioId, job.projectId, base, result.files, undefined, !libraryMoodboard);
      if (libraryMoodboard) await saveMoodboardProposal(database, job.studioId, result.outputs, result.files);
      if (!libraryMoodboard) {
        for (const file of result.files) newPaths.add(`${base}/${file.name}`);
        output = outputLinks(output, result.files, base);
      }
    } else {
      if (result.scriptCorrection) {
        const script = project.steps.find((row) => row.key === "guion");
        if (!script) throw new StageFailure("STEP_MISSING", "Falta el estado del guion.");
        const params = snapshot({ ...restoreSnapshot(asJsonObject(script.params), script.paramsExact), ...result.scriptCorrection });
        await saveStepFields(database, script.id, { params: params.json, paramsExact: params.exact });
        script.params = params.json;
        script.paramsExact = params.exact;
      }
      const state = project.steps.find((row) => row.key === step);
      if (!state) throw new StageFailure("STEP_MISSING", "Falta un paso del proyecto.");
      if (step === "assets" && result.units) {
        const params = restoreSnapshot(asJsonObject(state.params), state.paramsExact);
        const old = params.unidades;
        const unitParams = new Map<string, SignedObject[string]>();
        if (old && !Array.isArray(old) && Object.getPrototypeOf(old) === Object.prototype) {
          for (const [key, value] of Object.entries(old as SignedObject)) unitParams.set(key, value);
        }
        const revised = snapshot({ ...params, unidades: Object.fromEntries(result.units.map(({ key }) => [key, unitParams.get(key) ?? unitParams.get(`escena:${key}`) ?? {}])) });
        state.params = revised.json;
        state.paramsExact = revised.exact;
      }
      const signed = signedProjectSteps(project.steps);
      if (step === "guion") {
        const parameters = signed.get(step)?.params;
        if (parameters) {
          const normalized = snapshot(parameters);
          state.params = normalized.json;
          state.paramsExact = normalized.exact;
        }
      }
      const signatures = pipelineSignatures(signed);
      const version = state.versions.reduce((current, row) => Math.max(current, row.number), 0) + 1;
      versionNumber = version;
      const base = `pasos/${step}/v${version}`;
      output = outputLinks(output, result.files, base);
      if (result.export) {
        const expires = await registerExport(database, project.id, version, result.export);
        if (!output.requiere_revision) {
          const url = `/api/proyectos/${encodeURIComponent(job.projectKey)}/exportacion/${result.export.id}`;
          output = { ...output, exportacion: result.export.id, vista: url, descarga: `${url}?descargar=true`, vence: expires.toISOString() };
        }
      }
      const row = await database.stepVersion.create({ data: {
        stepId: state.id, number: version, signature: signatures.step(step), ownSignature: signatures.step(step, false),
        params: asJsonObject(state.params), paramsExact: state.paramsExact, outputs: output,
        summary: String(output.resumen ?? step), createdAt: new Date(),
      } });
      await connectArtifacts(database, job.studioId, job.projectId, base, result.files, row.id);
      if (result.units) {
        const generatedAt = new Date();
        const units = result.units.map((unit) => ({ key: unit.key, signature: unit.stale ? null : signatures.unit(step, unit.key),
          outputs: outputLinks(unit.outputs, result.files, base), generatedAt }));
        await saveLiveUnits(database, state.id, units, true);
        await database.stepVersionUnit.createMany({ data: units.map((unit) => ({ ...unit, versionId: row.id })) });
      }
      for (const file of result.files) newPaths.add(`${base}/${file.name}`);
      await requireLease(database, claim);
      await saveStepFields(database, state.id, { activeNumber: version, outputs: output, signature: row.signature,
        ownSignature: row.ownSignature, params: asJsonObject(state.params), paramsExact: state.paramsExact,
        ...(result.units && { invalidated: result.units.filter((unit) => unit.stale).map((unit) => unit.key) }), metadata: {} });
      await touchProject(database, project.id);
    }
    await database.jobObservation.create({ data: { jobId: job.id, step, elapsedMs, size: result.size } });
    const cursor = job.cursor + 1;
    await requireLease(database, claim);
    const projected = asJsonObject(publicProjectJson(output, job.projectKey, newPaths));
    const checkpoint = { version: versionNumber, huella: asJsonObject(job.payload).stageRevision ?? null };
    const resultView: JsonObject = { ...projected, paso: step, version: versionNumber };
    if (!isEphemeral) {
      for (const name of ["bloques", "palabras", "guion", "brief", "secciones", "comentarios", "escenas"] as const) {
        if (Array.isArray(projected[name]) || name === "brief") delete resultView[name];
      }
    }
    if (step === "render" && output.requiere_revision) {
      await appendEvent(database, job, "fin", {
        cursor, phase: step, state: "review", progress: 10_000, endedAt: new Date(),
        leaseId: null, leaseUntil: null, heartbeatAt: null, result: resultView,
        errorCode: "FINAL_REVIEW", message: reviewPolicy.message,
      }, { evento: "revision_final", ...checkpoint });
      return;
    }
    if (cursor === job.steps.length) {
      const counters = jobPayload.parse(job.payload).visual;
      const config = asJsonObject(project.config);
      let changed = false;
      for (const [list, ids, field] of [["capturas", counters?.appliedCaptures, "aplicada"], ["repaso", counters?.appliedNotes, "regenerado"]] as const) {
        const valid = z.array(z.uuid()).safeParse(ids);
        const entries = z.array(jsonObjectSchema).safeParse(config[list]);
        if (!valid.success || !valid.data.length || !entries.success) continue;
        const selected = new Set(valid.data);
        config[list] = entries.data.map((entry) => selected.has(String(entry.id)) ? { ...entry, [field]: true } : entry);
        changed = true;
      }
      if (changed) await saveProjectFields(database, project.id, { config });
      await appendEvent(database, job, "fin", {
        cursor, phase: step, state: "succeeded", progress: 10_000, endedAt: new Date(),
        leaseId: null, leaseUntil: null, heartbeatAt: null, result: resultView, message: SIGNAL_FOR_MESSAGES.succeeded,
      }, { evento: "paso_publicado", ...checkpoint });
      return;
    }
    await appendEvent(database, job, "progreso", {
      cursor, phase: step, progress: Math.max(job.progress, Math.floor(10_000 * cursor / job.steps.length)),
      result: resultView, message: `${step} listo`,
    }, { evento: "paso_publicado", ...checkpoint });
  });
  await cleanupRemoteMediaCopies(result.files.filter((file) => file.remoteKey).map((file) => file.checksum));
}
export async function updateBudget(studioId: string, projectKey: string, amount: string | null) {
  return writeStudio(studioId, async (database) => {
    const project = await findProject(studioId, projectKey, database);
    if (!project) return null;
    await assertProjectIdle(database, project.id);
    await saveProjectFields(database, project.id, { budgetUsd: amount });
    return { presupuesto_usd: amount, proyecto: projectKey };
  });
}
