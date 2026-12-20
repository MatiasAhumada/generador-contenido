import { castId, castSchema } from "@/schemas/cast.schema";
import { visualReference, type VisualReference } from "@/schemas/visual-reference.schema";
import { asJsonObject } from "@/server/domain/json";
import { modelSchema, effortSchema } from "@/server/domain/job";
import { ApiError } from "@/server/errors/api-error";
import { StageFailure } from "@/server/errors/job-errors";
import { notFound } from "@/server/http/route";
import { findProject, saveProjectFields } from "@/server/repository/project.repository";
import { assertProjectIdle } from "@/server/repository/job.repository";
import { writeStudio } from "@/server/repository/studio.repository";
import { findProjectMedia } from "@/server/repository/preset.repository";
import { readBlob } from "@/server/storage/media";
import { readImage } from "@/server/storage/r2";
import { analyzeVisualBytes } from "@/server/providers/reference-analysis";
import { providerMode } from "@/server/config/worker";
const pending = new Map<string, Promise<VisualReference>>();
async function saveState(studio: string, pid: string, id: string, reference: VisualReference) {
  await writeStudio(studio, async db => {
    const project = await findProject(studio, pid, db) ?? notFound(); const config = asJsonObject(project.config);
    const cast = castSchema.parse(config.elenco ?? []); const member = cast.find(row => row.id === id);
    if (!member || member.referencia.checksum !== reference.checksum) throw new ApiError(409, "CAST_CHANGED", "El personaje cambió durante el análisis. Volvé a analizarlo.");
    member.referencia = visualReference.parse(reference); config.elenco = JSON.parse(JSON.stringify(cast));
    if (reference.estado === "lista") config.fichas_referencia = { ...asJsonObject(config.fichas_referencia ?? {}), [reference.checksum]: asJsonObject(reference) };
    await saveProjectFields(db, project.id, { config });
  });
}
// The worker supplies its immutable job choice; HTTP callers cannot bypass the idle check.
export async function analyzeCastMember(studio: string, pid: string, rawId: string, signal: AbortSignal, workerChoice?: { model: string; effort: string }) {
  const id = castId.parse(rawId); const project = await findProject(studio, pid) ?? notFound();
  const member = castSchema.parse(asJsonObject(project.config).elenco ?? []).find(row => row.id === id) ?? notFound();
  const reference = member.referencia;
  if (reference.estado === "lista" && reference.ficha) return reference;
  const key = `${studio}:${project.id}:${id}:${reference.checksum}`;
  const existing = pending.get(key); if (existing) return existing;
  const work = (async () => {
    if (!workerChoice) await writeStudio(studio, async db => { await assertProjectIdle(db, project.id); });
    await saveState(studio, pid, id, { checksum: reference.checksum, path: reference.path, estado: "analizando" });
    try {
      const params = asJsonObject(project.steps.find(step => step.key === "guion")?.params ?? {});
      const choice = workerChoice ?? { model: modelSchema.parse(params.modelo), effort: effortSchema.parse(params.esfuerzo) };
      const media = await findProjectMedia(studio, pid, reference.path) ?? notFound();
      const bytes = media.artifact.remoteKey ? await readImage(studio, media.artifact.checksum, media.artifact.remoteKey, media.artifact.remoteBucket, signal) : await readBlob(media.artifact.checksum);
      const fixture = providerMode() === "fixture";
      const ficha = await analyzeVisualBytes(studio, choice, bytes, signal, fixture);
      const ready = visualReference.parse({ checksum: reference.checksum, path: reference.path, estado: "lista", ficha, simulado: fixture });
      await saveState(studio, pid, id, ready); return ready;
    } catch (error) {
      const code = error instanceof StageFailure || error instanceof ApiError ? error.code : "REFERENCE_ANALYSIS_INVALID";
      const motivo = `No se pudo analizar este personaje (${code}). Revisá Codex, reemplazá su imagen o quitalo explícitamente.`;
      await saveState(studio, pid, id, { checksum: reference.checksum, path: reference.path, estado: "error", motivo });
      throw new ApiError(400, "CAST_ANALYSIS_FAILED", motivo);
    }
  })().finally(() => pending.delete(key));
  pending.set(key, work); return work;
}
