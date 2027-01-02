import type { Job } from "@/generated/prisma/client";
import type { ProjectDetails } from "@/server/repository/project.repository";
import { verticalStep } from "@/server/domain/job";
import { pipelineSignatures } from "@/server/domain/pipeline";
import { signedProjectSteps } from "@/server/domain/project-view";
import { canonicalJson } from "@/server/domain/legacy-json";
import { asJsonObject } from "@/server/domain/json";
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";

export function stageRevision(project: ProjectDetails, job: Job): string {
  const step = verticalStep.parse(job.steps[job.cursor]);
  const signed = signedProjectSteps(project.steps);
  const graph = pipelineSignatures(signed);
  const config = asJsonObject(project.config);
  delete config.preparacion_visual;
  delete config.direccion_elenco;
  const inputs = {
    studio: job.studioId, project: project.id, command: job.inputHash, mode: asJsonObject(job.payload).providerMode, step,
    active: signed.get(step)?.active ?? null, signature: graph.step(step),
    config,
    ...(step === "render" && { audioReview: signed.get("revision_audio")?.active ?? null }),
  };
  return createHash("sha256").update(canonicalJson(inputs)).digest("hex");
}

// Read source bytes rather than transpiler caches before taking another job.
const roots = ["src/server", "src/schemas", "src/constants", "src/lib"];
export const WORKER_RELOAD_EXIT = 75;
export class WorkerRevisionChanged extends Error {}
export async function workerSourceRevision(root = process.cwd()) {
  const files: string[] = [];
  async function walk(directory: string) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) await walk(path);
      else if (entry.name.endsWith(".ts")) files.push(path);
    }
  }
  for (const directory of roots) await walk(resolve(root, directory));
  const hash = createHash("sha256");
  for (const path of files.sort()) { hash.update(path.slice(resolve(root).length)); hash.update(await readFile(path)); }
  return hash.digest("hex");
}
export function revisionGuard(expected: string, read = workerSourceRevision) {
  let checkedAt = 0;
  return async () => {
    if (Date.now() - checkedAt < 1000) return;
    if (await read() !== expected) throw new WorkerRevisionChanged();
    checkedAt = Date.now();
  };
}
