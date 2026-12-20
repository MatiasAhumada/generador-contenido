import type { z } from "zod";
import type { Job } from "@/generated/prisma/client";
import type { ProjectDetails } from "@/server/repository/project.repository";
import type { JobClaim, VerticalStep, jobPayload } from "@/server/domain/job";
import { asJsonObject } from "@/server/domain/json";
import { StageFailure } from "@/server/errors/job-errors";
import { findProjectMedia } from "@/server/repository/preset.repository";
import { readBlob } from "@/server/storage/media";
import { readImage } from "@/server/storage/r2";

export interface StageContext {
  claim: JobClaim; job: Job; project: ProjectDetails; payload: z.output<typeof jobPayload>;
  signal: AbortSignal; update: (fraction: number, message: string) => Promise<void>;
}

export function stepParams(project: ProjectDetails, key: VerticalStep) {
  return asJsonObject(project.steps.find((step) => step.key === key)?.params ?? {});
}

export function stepOutputs(project: ProjectDetails, key: VerticalStep) {
  return asJsonObject(project.steps.find((step) => step.key === key)?.outputs ?? {});
}

export async function projectArtifact(context: Pick<StageContext, "project">, path: string) {
  const local = path.replace(/\\/g, "/");
  let expected = local;
  if (!context.project.files.some((file) => file.path === expected)) {
    expected = context.project.files.find((file) => local.endsWith(`/${file.path}`))?.path ?? local;
  }
  const file = await findProjectMedia(context.project.studioId, context.project.publicId, expected);
  if (!file) throw new StageFailure("MISSING_STAGE_FILE", "Falta un archivo de la versión activa.");
  return file.artifact;
}

export async function projectBlob(context: StageContext, path: string) {
  const artifact = await projectArtifact(context, path);
  if (artifact.remoteKey) return readImage(context.project.studioId, artifact.checksum, artifact.remoteKey, artifact.remoteBucket, context.signal);
  return readBlob(artifact.checksum);
}
