import type { ArtifactDraft } from "@/server/domain/job";
import { asJsonObject, type JsonObject } from "@/server/domain/json";
import { findProject, saveProjectFields } from "@/server/repository/project.repository";
import { writeStudio } from "@/server/repository/studio.repository";
import { requireLease } from "@/server/repository/job.repository";
import { StageFailure } from "@/server/errors/job-errors";
import { visualHash } from "./visual-plan";
import type { StageContext } from "./context";
export function preparedPath(file: ArtifactDraft) { return `preparacion/${file.checksum}/${file.name}`; }
export async function visualCheckpoint(context: StageContext, fingerprint: string, metadata: JsonObject, scene?: JsonObject, files: ArtifactDraft[] = []) {
  const linked = files.map(file => ({ ...file, projectPath: preparedPath(file) }));
  await writeStudio(context.claim.studioId, async db => {
    await requireLease(db, context.claim); const project = await findProject(context.claim.studioId, context.project.publicId, db);
    if (!project || project.id !== context.project.id) throw new StageFailure("PROJECT_NOT_FOUND", "El proyecto ya no existe.");
    for (const file of linked) {
      const artifact = await db.mediaArtifact.upsert({ where: { studioId_checksum: { studioId: project.studioId, checksum: file.checksum } }, create: { studioId: project.studioId, checksum: file.checksum, bytes: file.bytes, remoteKey: file.remoteKey, remoteBucket: file.remoteBucket }, update: {} });
      if (artifact.bytes !== file.bytes) throw new StageFailure("INVALID_ARTIFACT", "El archivo preparado no coincide con su huella.");
      if (file.remoteKey && !artifact.remoteKey) await db.mediaArtifact.updateMany({ where: { id: artifact.id, remoteKey: null }, data: { remoteKey: file.remoteKey, remoteBucket: file.remoteBucket ?? null } });
      await db.projectArtifact.upsert({ where: { projectId_path: { projectId: project.id, path: file.projectPath } }, create: { projectId: project.id, path: file.projectPath, artifactId: artifact.id }, update: {} });
    }
    const config = asJsonObject(project.config); const prior = asJsonObject(config.preparacion_visual ?? {});
    const previous = prior.huella === fingerprint && Array.isArray(prior.escenas) ? prior.escenas : [];
    const scenes = scene ? [...previous.filter(row => asJsonObject(row).id !== scene.id), scene].sort((a, b) => String(asJsonObject(a).id).localeCompare(String(asJsonObject(b).id))) : previous;
    config.preparacion_visual = { ...prior, ...(prior.huella !== fingerprint && { escenas: [] }), ...metadata, huella: fingerprint, escenas: scenes };
    await saveProjectFields(db, project.id, { config }); context.project.config = config;
  });
  for (const file of linked) if (!context.project.files.some(row => row.path === file.projectPath)) context.project.files.push({ path: file.projectPath });
  return linked;
}
export function checkpointFingerprint(input: unknown) { return visualHash(asJsonObject(input)); }
