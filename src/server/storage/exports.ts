import { randomUUID } from "node:crypto";
import { copyFile, readFile, writeFile, lstat, mkdir, mkdtemp, open, readdir, rename, rm, unlink, utimes } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join, resolve, sep } from "node:path";
import { z } from "zod";
import { hashFile } from "./media";

export const exportId = z.string().regex(/^[0-9a-f]{32}$/);
const workName = /^work-[a-zA-Z0-9]{6}$/;
const clipDigest = z.string().regex(/^[a-f0-9]{64}$/);
const clipName = /^shot-[a-f0-9]{64}\.clip(?:\.json)?$/;
const missing = z.object({ code: z.literal("ENOENT") });
const oneDay = 24 * 60 * 60_000;
export type ExportUsage = { totalBytes: number; intermediateBytes: number; exportBytes: number };

function exportRoot() {
  return resolve(z.string().refine(isAbsolute).parse(process.env.STUDIO_EXPORT_ROOT || join(tmpdir(), "delta-studio-exports")));
}

export function exportPath(id: string) {
  return join(exportRoot(), `${exportId.parse(id)}.mp4`);
}

export async function makeRenderDirectory() {
  const root = exportRoot();
  await mkdir(root, { recursive: true, mode: 0o700 });
  return mkdtemp(join(root, "work-"));
}

export async function dropRenderDirectory(path: string) {
  const directory = resolve(path);
  const prefix = `${exportRoot()}${sep}`;
  if (!directory.startsWith(prefix) || !workName.test(directory.slice(prefix.length))) throw new Error("Directorio temporal inválido.");
  await rm(directory, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
}

export async function stashExport(path: string, signal: AbortSignal) {
  const file = await hashFile(path);
  if (!file.bytes) throw new Error("La exportación está vacía.");
  signal.throwIfAborted();
  const id = randomUUID().replaceAll("-", "");
  await rename(path, exportPath(id));
  return { id, ...file };
}

export async function openExport(id: string) {
  try { return await open(exportPath(id), "r"); } catch (error) {
    if (missing.safeParse(error).success) return null;
    throw error;
  }
}

export async function removeExport(id: string): Promise<boolean> {
  try {
    await unlink(exportPath(id));
    return true;
  } catch (error) {
    return missing.safeParse(error).success;
  }
}

function clipPath(digest: string) {
  return join(exportRoot(), `shot-${clipDigest.parse(digest)}.clip`);
}

const shotManifest = z.object({ checksum: clipDigest, evidence: z.json() });

export async function reuseShot(digest: string, local: string) {
  const candidate = clipPath(digest);
  try {
    const manifest = shotManifest.parse(JSON.parse(await readFile(candidate + ".json", "utf8")));
    await copyFile(candidate, local);
    const file = await hashFile(local);
    if (!file.bytes || file.checksum !== manifest.checksum) {
      await unlink(local);
      return null;
    }
    const now = new Date();
    await Promise.all([candidate, candidate + ".json"].map(path => utimes(path, now, now)));
    return manifest;
  } catch (error) {
    if (missing.safeParse(error).success || error instanceof SyntaxError || error instanceof z.ZodError) return null;
    throw error;
  }
}

export async function storeShot(digest: string, local: string, evidence: unknown) {
  const candidate = clipPath(digest);
  const file = await hashFile(local);
  if (!file.bytes) throw new Error("El plano está vacío.");
  const manifest = shotManifest.parse({ checksum: file.checksum, evidence });
  const temporary = local + ".cache";
  await copyFile(local, temporary);
  await writeFile(temporary + ".json", JSON.stringify(manifest));
  await rename(temporary, candidate);
  await rename(temporary + ".json", candidate + ".json");
}

export async function cleanRenderOrphans(exists: (id: string) => Promise<boolean>) {
  const root = exportRoot();
  const entries = await readdir(root, { withFileTypes: true }).catch((error: unknown) => {
    if (missing.safeParse(error).success) return [];
    throw error;
  });
  for (const entry of entries) {
    const id = entry.name.slice(0, -4);
    const directory = entry.isDirectory() && workName.test(entry.name);
    const video = entry.isFile() && entry.name.endsWith(".mp4") && exportId.safeParse(id).success;
    const cached = entry.isFile() && clipName.test(entry.name);
    if (!directory && !video && !cached) continue;
    const path = join(root, entry.name);
    const age = await lstat(path).then((file) => Date.now() - file.mtimeMs, () => 0);
    if (age < oneDay) continue;
    if (directory) await dropRenderDirectory(path).catch(() => {});
    else if (cached) await unlink(path).catch(() => {});
    else if (!await exists(id)) await removeExport(id);
  }
}

export async function measureExportUsage(): Promise<ExportUsage> {
  const root = exportRoot();
  const usage: ExportUsage = { totalBytes: 0, intermediateBytes: 0, exportBytes: 0 };
  async function measure(directory: string): Promise<void> {
    const entries = await readdir(directory, { withFileTypes: true }).catch((error: unknown) => {
      if (missing.safeParse(error).success) return [];
      throw error;
    });
    for (const entry of entries) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) {
        await measure(path);
        continue;
      }
      if (!entry.isFile()) continue;
      const info = await lstat(path).catch(() => null);
      if (!info) continue;
      usage.totalBytes += info.size;
      if (entry.name.endsWith(".mp4")) usage.exportBytes += info.size;
      else usage.intermediateBytes += info.size;
    }
  }
  await measure(root);
  return usage;
}
