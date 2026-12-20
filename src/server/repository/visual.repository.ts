import type { StepKey } from "@/constants/pipeline.constant";
import type { ArtifactDraft } from "@/server/domain/job";
import { asJsonObject, type JsonObject } from "@/server/domain/json";
import { restoreSnapshot, snapshot } from "@/server/domain/legacy-json";
import { notFound } from "@/server/http/route";
import { assertProjectIdle } from "./job.repository";
import { findProject, saveProjectFields, saveStepFields, touchProject, type ProjectDetails } from "./project.repository";
import { writeStudio } from "./studio.repository";

export async function visualProject(studioId: string, pid: string) {
  return await findProject(studioId, pid) ?? notFound();
}

export function updateVisualParams(studioId: string, pid: string, key: StepKey,
  update: (current: JsonObject, project: ProjectDetails) => JsonObject) {
  return writeStudio(studioId, async (database) => {
    const project = await findProject(studioId, pid, database) ?? notFound();
    const step = project.steps.find((row) => row.key === key) ?? notFound();
    await assertProjectIdle(database, project.id);
    const next = update(asJsonObject(step.params), project);
    const params = snapshot({ ...restoreSnapshot(asJsonObject(step.params), step.paramsExact), ...next });
    await saveStepFields(database, step.id, { params: params.json, paramsExact: params.exact });
    await touchProject(database, project.id);
    return params.json;
  });
}

export function editProjectConfig<T>(studioId: string, pid: string, update: (config: JsonObject, project: ProjectDetails) => T) {
  return writeStudio(studioId, async (database) => {
    const project = await findProject(studioId, pid, database) ?? notFound();
    const config = asJsonObject(project.config);
    const result = update(config, project);
    await saveProjectFields(database, project.id, { config, revision: { increment: 1 } });
    return result;
  });
}

export function attachVisualFiles(studioId: string, pid: string, folder: string, files: ArtifactDraft[],
  update?: (config: JsonObject, paths: string[]) => void) {
  return writeStudio(studioId, async (database) => {
    const project = await findProject(studioId, pid, database) ?? notFound();
    const paths = [];
    for (const file of files) {
      const artifact = await database.mediaArtifact.upsert({ where: { studioId_checksum: { studioId, checksum: file.checksum } },
        create: { studioId, checksum: file.checksum, bytes: file.bytes,
          remoteKey: file.remoteKey ?? null, remoteBucket: file.remoteBucket ?? null }, update: {} });
      if (file.remoteKey && !artifact.remoteKey) await database.mediaArtifact.updateMany({ where: { id: artifact.id, remoteKey: null }, data: { remoteKey: file.remoteKey, remoteBucket: file.remoteBucket ?? null } });
      const path = `${folder}/${file.name}`;
      await database.projectArtifact.create({ data: { projectId: project.id, path, artifactId: artifact.id } });
      paths.push(path);
    }
    if (update) {
      const config = asJsonObject(project.config);
      update(config, paths);
      await saveProjectFields(database, project.id, { config, revision: { increment: 1 } });
    }
    return paths;
  });
}

export function proposalJob(studioId: string, projectKey: string, kind: string, id?: string) {
  return writeStudio(studioId, (database) => database.job.findFirst({
    where: { studioId, projectKey, kind, state: "succeeded", id, project: { trashedAt: null } }, orderBy: { createdAt: "desc" },
  }));
}
