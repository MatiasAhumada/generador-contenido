import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";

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
