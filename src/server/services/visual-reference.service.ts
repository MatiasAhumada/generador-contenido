import sharp from "sharp";
import { visualReference, referenceUpload, type VisualReference } from "@/schemas/visual-reference.schema";
import { asJsonObject } from "@/server/domain/json";
import { snapshot } from "@/server/domain/legacy-json";
import { ApiError } from "@/server/errors/api-error";
import { notFound } from "@/server/http/route";
import { draftImageArtifact } from "@/server/pipeline/artifacts";
import { assertProjectIdle } from "@/server/repository/job.repository";
import { findProject, saveProjectFields, saveStepFields, touchProject } from "@/server/repository/project.repository";
import { writeStudio } from "@/server/repository/studio.repository";
import { putImage } from "@/server/storage/r2";
import { readImage } from "@/server/storage/r2";
import { readBlob } from "@/server/storage/media";
import { findProjectMedia } from "@/server/repository/preset.repository";
import { providerMode } from "@/server/config/worker";
import { analyzeVisualBytes } from "@/server/providers/reference-analysis";
import { effortSchema, modelSchema } from "@/server/domain/job";
import { StageFailure } from "@/server/errors/job-errors";

const pendingAnalyses = new Map<string, Promise<VisualReference>>();

export async function normalizeReference(input: unknown) {
  const upload = referenceUpload.parse(input);
  try {
    const bytes = Buffer.from(upload.imagen.split(",")[1], "base64");
    const image = sharp(bytes, { limitInputPixels: 20_000_000, failOn: "error", animated: false });
    const meta = await image.metadata();
    if (!meta.width || !meta.height || Math.min(meta.width, meta.height) < 64 || !["jpeg", "png", "webp"].includes(meta.format ?? "") || (meta.pages ?? 1) > 1) throw new Error();
    return await image.autoOrient().resize({ width: 1536, height: 1536, fit: "inside", withoutEnlargement: true }).webp({ quality: 88 }).toBuffer();
  } catch { throw new ApiError(400, "REFERENCE_IMAGE_INVALID", "Usá una imagen PNG, JPEG o WebP estática de al menos 64 × 64 píxeles."); }
}

export async function getReference(studio: string, pid: string) {
  const project = await findProject(studio, pid) ?? notFound();
  return visualReference.safeParse(asJsonObject(project.config).referencia_visual).data ?? null;
}

export async function saveReference(studio: string, pid: string, input: unknown | null) {
  const initial = await findProject(studio, pid) ?? notFound();
  if (input !== null && Array.isArray(asJsonObject(initial.config).elenco) && (asJsonObject(initial.config).elenco as unknown[]).length) throw new ApiError(409, "CAST_REFERENCE_CONFLICT", "Ya hay un elenco individual. Quitalo explícitamente antes de usar una referencia general; los archivos anteriores se conservan.");
  const bytes = input === null ? null : await normalizeReference(input);
  const prepared = bytes ? await draftImageArtifact("reference.webp", bytes) : null;
  const prior = visualReference.safeParse(asJsonObject(initial.config).referencia_visual).data;
  if (prepared && prior?.checksum === prepared.checksum) return prior;
  const remote = bytes && prepared ? await putImage(studio, prepared.checksum, bytes, AbortSignal.timeout(30_000), { id: initial.id, name: initial.publicId }) : undefined;
  return writeStudio(studio, async (db) => {
    const project = await findProject(studio, pid, db) ?? notFound();
    await assertProjectIdle(db, project.id);
    const config = asJsonObject(project.config);
    const previous = visualReference.safeParse(config.referencia_visual).data;
    const assets = project.steps.find((step) => step.key === "assets") ?? notFound();
    let reference: VisualReference | null = null;
    if (bytes && prepared) {
      const file = prepared;
      if (previous?.checksum === file.checksum) return previous;
      const artifact = await db.mediaArtifact.upsert({ where: { studioId_checksum: { studioId: studio, checksum: file.checksum } }, create: { studioId: studio, checksum: file.checksum, bytes: file.bytes, remoteKey: remote?.key, remoteBucket: remote?.bucket }, update: {} });
      if (remote && !artifact.remoteKey) await db.mediaArtifact.updateMany({ where: { id: artifact.id, remoteKey: null }, data: { remoteKey: remote.key, remoteBucket: remote.bucket } });
      const path = `referencias/${file.checksum}.webp`;
      await db.projectArtifact.upsert({ where: { projectId_path: { projectId: project.id, path } }, create: { projectId: project.id, path, artifactId: artifact.id }, update: {} });
      const cached = visualReference.safeParse(asJsonObject(config.fichas_referencia ?? {})[file.checksum]).data;
      reference = cached?.estado === "lista" ? cached : { checksum: file.checksum, path, estado: "pendiente" };
    }
    if (!reference && !previous) return null;
    config.referencia_visual = reference ? asJsonObject(reference) : null;
    const params = snapshot({ ...asJsonObject(assets.params), referencia_huella: reference?.checksum ?? "" });
    await saveStepFields(db, assets.id, { params: params.json, paramsExact: params.exact });
    await saveProjectFields(db, project.id, { config });
    await touchProject(db, project.id);
    return reference;
  });
}

export async function updateReferenceState(studio: string, pid: string, reference: VisualReference) {
  reference = visualReference.parse(JSON.parse(JSON.stringify(reference)));
  await writeStudio(studio, async (db) => {
    const project = await findProject(studio, pid, db) ?? notFound(); const config = asJsonObject(project.config);
    if (visualReference.safeParse(config.referencia_visual).data?.checksum !== reference.checksum) throw new ApiError(409, "REFERENCE_CHANGED", "La referencia cambió durante su análisis.");
    config.referencia_visual = asJsonObject(reference);
    if (reference.estado === "lista") config.fichas_referencia = { ...asJsonObject(config.fichas_referencia ?? {}), [reference.checksum]: asJsonObject(reference) };
    await saveProjectFields(db, project.id, { config });
  });
}

export async function analyzeSavedReference(studio: string, pid: string, signal: AbortSignal) {
  const project = await findProject(studio, pid) ?? notFound();
  const reference = visualReference.safeParse(asJsonObject(project.config).referencia_visual).data;
  if (!reference) throw new ApiError(400, "REFERENCE_REQUIRED", "Cargá primero una imagen de referencia.");
  if (reference.estado === "lista" && reference.ficha) return reference;
  const key = `${studio}:${project.id}:${reference.checksum}`;
  const pending = pendingAnalyses.get(key); if (pending) return pending;
  const work = (async () => {
    await writeStudio(studio, async (db) => { await assertProjectIdle(db, project.id); });
    await updateReferenceState(studio, pid, { ...reference, estado: "analizando" });
    try {
      const file = await findProjectMedia(studio, pid, reference.path) ?? notFound();
      const image = file.artifact.remoteKey ? await readImage(studio, file.artifact.checksum, file.artifact.remoteKey, file.artifact.remoteBucket, signal) : await readBlob(file.artifact.checksum);
      const params = asJsonObject(project.steps.find((step) => step.key === "guion")?.params ?? {});
      const model = modelSchema.safeParse(params.modelo); const effort = effortSchema.safeParse(params.esfuerzo);
      if (!model.success || !effort.success) throw new ApiError(400, "CODEX_MODEL_REQUIRED", "Elegí modelo y esfuerzo en Guion antes de analizar la foto.");
      const simulated = providerMode() === "fixture";
      const ficha = await analyzeVisualBytes(studio, { model: model.data, effort: effort.data }, image, signal, simulated);
      const ready = visualReference.parse({ checksum: reference.checksum, path: reference.path, estado: "lista", ficha, simulado: simulated });
      await updateReferenceState(studio, pid, ready); return ready;
    } catch (error) {
      const code = error instanceof StageFailure || error instanceof ApiError ? error.code : "REFERENCE_ANALYSIS_INVALID";
      const failed = { ...reference, estado: "error" as const, motivo: `No se pudo analizar la foto (${code}). Revisá Codex y el modelo elegido, reemplazala o quitá la referencia explícitamente.` };
      await updateReferenceState(studio, pid, failed); throw new ApiError(400, "REFERENCE_ANALYSIS_FAILED", failed.motivo);
    }
  })().finally(() => pendingAnalyses.delete(key));
  pendingAnalyses.set(key, work); return work;
}
