import { randomBytes, createHash } from "node:crypto";
import { castSchema, castUpload, castId } from "@/schemas/cast.schema";
import { visualReference } from "@/schemas/visual-reference.schema";
import { asJsonObject } from "@/server/domain/json";
import { snapshot } from "@/server/domain/legacy-json";
import { ApiError } from "@/server/errors/api-error";
import { notFound } from "@/server/http/route";
import { normalizeReference } from "./visual-reference.service";
import { draftImageArtifact } from "@/server/pipeline/artifacts";
import { putImage } from "@/server/storage/r2";
import { findProject, saveProjectFields, saveStepFields, touchProject } from "@/server/repository/project.repository";
import { assertProjectIdle } from "@/server/repository/job.repository";
import { writeStudio } from "@/server/repository/studio.repository";
export async function projectCast(studio: string, pid: string) {
  const project = await findProject(studio, pid) ?? notFound();
  return castSchema.parse(asJsonObject(project.config).elenco ?? []);
}
export async function editCast(studio: string, pid: string, raw: unknown, remove = false) {
  const project = await findProject(studio, pid) ?? notFound();
  if (!remove && asJsonObject(project.config).referencia_visual) throw new ApiError(409, "CAST_REFERENCE_CONFLICT", "Quitá explícitamente la referencia general antes de cargar el elenco. Sus archivos históricos se conservan.");
  const input = remove ? null : castUpload.parse(raw); const id = input?.id ?? (remove ? castId.parse(raw) : `P_${randomBytes(8).toString("hex")}`);
  const bytes = input ? await normalizeReference({ imagen: input.imagen }) : null;
  const file = bytes ? await draftImageArtifact("cast.webp", bytes) : null;
  const remote = file && bytes ? await putImage(studio, file.checksum, bytes, AbortSignal.timeout(30_000), { id: project.id, name: project.publicId }) : null;
  return writeStudio(studio, async (db) => {
    const current = await findProject(studio, pid, db) ?? notFound(); await assertProjectIdle(db, current.id);
    const config = asJsonObject(current.config); const cast = castSchema.parse(config.elenco ?? []); const prior = cast.find((member) => member.id === id);
    if (remove && !prior) notFound();
    let next = cast.filter((member) => member.id !== id);
    if (input && file) {
      const artifact = await db.mediaArtifact.upsert({ where: { studioId_checksum: { studioId: studio, checksum: file.checksum } }, create: { studioId: studio, checksum: file.checksum, bytes: file.bytes, remoteKey: remote?.key, remoteBucket: remote?.bucket }, update: {} });
      if (remote && !artifact.remoteKey) await db.mediaArtifact.updateMany({ where: { id: artifact.id, remoteKey: null }, data: { remoteKey: remote.key, remoteBucket: remote.bucket } });
      const path = `referencias/${file.checksum}.webp`;
      await db.projectArtifact.upsert({ where: { projectId_path: { projectId: current.id, path } }, create: { projectId: current.id, path, artifactId: artifact.id }, update: {} });
      const cached = prior?.referencia.checksum === file.checksum ? prior.referencia : visualReference.safeParse(asJsonObject(config.fichas_referencia ?? {})[file.checksum]).data;
      next.push({ id, nombre: input.nombre, rol: input.rol, referencia: cached ?? { checksum: file.checksum, path, estado: "pendiente" } });
    }
    next = castSchema.parse(next);
    const fingerprint = createHash("sha256").update(JSON.stringify(next.map((member) => [member.id, member.nombre, member.rol, member.referencia.checksum]).sort())).digest("hex");
    config.elenco = JSON.parse(JSON.stringify(next)); config.elenco_bloqueo = null; config.direccion_elenco = null;
    const assets = current.steps.find((step) => step.key === "assets") ?? notFound();
    const params = snapshot({ ...asJsonObject(assets.params), elenco_huella: fingerprint });
    await saveStepFields(db, assets.id, { params: params.json, paramsExact: params.exact });
    await saveProjectFields(db, current.id, { config }); await touchProject(db, current.id); return next;
  });
}
export function assertCastProductionReady(config: unknown, mode?: unknown) {
  const data = asJsonObject(config);
  if (castSchema.parse(data.elenco ?? []).length && data.referencia_visual) throw new ApiError(409, "CAST_REFERENCE_CONFLICT", "Hay una referencia general y un elenco. Elegí explícitamente cuál usar antes de generar.");
  if (castSchema.parse(data.elenco ?? []).length && (mode ?? data.modo_visual) !== "hibrido") throw new ApiError(409, "CAST_MODE_REQUIRED", "El elenco requiere Híbrido automático. No se sustituye por el personaje genérico.");
}

export async function castView(studio: string, pid: string) {
  const project = await findProject(studio, pid) ?? notFound(); const config = asJsonObject(project.config);
  const elenco = castSchema.parse(config.elenco ?? []);
  const direction = asJsonObject(asJsonObject(config.direccion_elenco ?? {}).direccion ?? asJsonObject(project.steps.find(step => step.key === "guion")?.outputs ?? {}).direccion_hibrida ?? {});
  const planned = castSchema.safeParse(direction.elenco);
  const current = planned.success && JSON.stringify(planned.data.map(row => [row.id, row.nombre, row.rol, row.referencia.checksum])) === JSON.stringify(elenco.map(row => [row.id, row.nombre, row.rol, row.referencia.checksum]));
  return { elenco, motivo: typeof config.elenco_bloqueo === "string" ? config.elenco_bloqueo : null, reparto: current ? direction.reparto ?? null : null };
}
// Messages here are constructed from validated capabilities, never raw provider responses.
export async function castBlocker(studio: string, pid: string, message: string | null) {
  await writeStudio(studio, async db => {
    const project = await findProject(studio, pid, db) ?? notFound();
    await saveProjectFields(db, project.id, { config: { ...asJsonObject(project.config), elenco_bloqueo: message } });
  });
}
