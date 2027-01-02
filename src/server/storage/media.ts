import { createHash, randomUUID } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { copyFile, link, mkdir, open, readFile, readdir, rename, rm, stat, unlink, type FileHandle } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { z } from "zod";
import { StageFailure } from "@/server/errors/job-errors";

const localRoot = z.string().min(1).refine(isAbsolute);
const digestSchema = z.string().regex(/^[a-f0-9]{64}$/);
const recoveryFile = /^[a-f0-9]{64}\.webp$/;
const RECOVERY_TTL_MS = 24 * 60 * 60_000;
const RECOVERY_TEMP_TTL_MS = 15 * 60_000;
const RECOVERY_LIMIT_BYTES = 512 * 1024 * 1024;
const MAX_RECOVERY_IMAGE_BYTES = 20 * 1024 * 1024;
const mediaTypes: Readonly<Record<string, string>> = {
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp",
  ".gif": "image/gif", ".avif": "image/avif", ".svg": "image/svg+xml",
  ".wav": "audio/wav", ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".ogg": "audio/ogg",
  ".flac": "audio/flac", ".mp4": "video/mp4", ".webm": "video/webm",
  ".json": "application/json", ".jsonl": "application/x-ndjson", ".txt": "text/plain; charset=utf-8",
  ".srt": "text/plain; charset=utf-8", ".vtt": "text/vtt; charset=utf-8",
};

export function mediaRoot(): string {
  const parsed = localRoot.safeParse(process.env.STUDIO_MEDIA_ROOT);
  if (!parsed.success) throw new Error("STUDIO_MEDIA_ROOT debe indicar una ruta absoluta.");
  return parsed.data;
}

export function mediaType(path: string): string {
  const extension = /\.[a-z0-9]+$/i.exec(path)?.[0].toLowerCase() ?? "";
  return mediaTypes[extension] ?? "application/octet-stream";
}

export function mediaKey(parts: string[]): string | null {
  if (!parts.length || parts.some((part) => !part || part === "." || part === ".." || /[/\\\u0000-\u001f]/.test(part))) return null;
  return parts.join("/");
}

function objectPath(root: string, checksum: string): string {
  return join(root, "objects", digestSchema.parse(checksum).slice(0, 2), checksum);
}

function recoveryRoot(root: string): string {
  return join(root, "image-recovery");
}

function recoveryPath(checksum: string): string {
  return join(recoveryRoot(mediaRoot()), `${digestSchema.parse(checksum)}.webp`);
}

async function recoveryUsage(root: string): Promise<number> {
  const directory = recoveryRoot(root);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const entries = await readdir(directory, { withFileTypes: true });
  let used = 0;
  const now = Date.now();
  for (const entry of entries) {
    if (!entry.isFile() || (!recoveryFile.test(entry.name) && !entry.name.endsWith(".pending"))) continue;
    const path = join(directory, entry.name);
    const info = await stat(path).catch(() => null);
    if (!info) continue;
    const lifetime = entry.name.endsWith(".pending") ? RECOVERY_TEMP_TTL_MS : RECOVERY_TTL_MS;
    if (now - info.mtimeMs >= lifetime) {
      await rm(path, { force: true });
      continue;
    }
    used += info.size;
  }
  return used;
}

export async function stageRecoveryBlob(source: string, checksum: string, bytes: bigint): Promise<void> {
  const root = mediaRoot();
  const directory = recoveryRoot(root);
  const target = join(directory, `${digestSchema.parse(checksum)}.webp`);
  if (bytes <= 0n || bytes > BigInt(MAX_RECOVERY_IMAGE_BYTES)) {
    throw new StageFailure("IMAGE_RECOVERY_LIMIT", "La imagen supera el tamaño permitido para recuperación temporal.");
  }
  const existing = await stat(target).catch(() => null);
  if (existing) {
    if (Date.now() - existing.mtimeMs < RECOVERY_TTL_MS) {
      const checked = await hashFile(target);
      if (checked.checksum !== checksum || checked.bytes !== bytes) throw new Error("El archivo de recuperación no coincide con su checksum.");
      return;
    }
    await rm(target, { force: true });
  }
  const used = await recoveryUsage(root);
  if (used + Number(bytes) > RECOVERY_LIMIT_BYTES) {
    throw new StageFailure("IMAGE_RECOVERY_LIMIT", "El espacio temporal de recuperación de imágenes alcanzó su límite.");
  }
  const pending = join(directory, `.${randomUUID()}.pending`);
  try {
    await copyFile(source, pending);
    const checked = await hashFile(pending);
    if (checked.checksum !== checksum || checked.bytes !== bytes) throw new Error("El origen cambió durante la preparación.");
    await rename(pending, target);
  } finally {
    await rm(pending, { force: true });
  }
}

export async function readRecoveryBlob(checksum: string, bytes: bigint): Promise<Buffer | null> {
  const path = recoveryPath(checksum);
  try {
    const content = await readFile(path);
    const info = await stat(path);
    if (Date.now() - info.mtimeMs >= RECOVERY_TTL_MS) {
      await rm(path, { force: true });
      return null;
    }
    if (BigInt(content.byteLength) !== bytes || createHash("sha256").update(content).digest("hex") !== checksum) {
      await rm(path, { force: true });
      return null;
    }
    return content;
  } catch (error) {
    if (z.object({ code: z.literal("ENOENT") }).safeParse(error).success) return null;
    throw error;
  }
}

export function removeRecoveryBlob(checksum: string): Promise<void> {
  return rm(recoveryPath(checksum), { force: true });
}

export async function cleanupImageRecovery(): Promise<number> {
  return recoveryUsage(mediaRoot());
}

export async function measureImageRecoveryUsage(): Promise<number> {
  const directory = recoveryRoot(mediaRoot());
  const entries = await readdir(directory, { withFileTypes: true }).catch((error: unknown) => {
    if (z.object({ code: z.literal("ENOENT") }).safeParse(error).success) return [];
    throw error;
  });
  let used = 0;
  for (const entry of entries) {
    if (!entry.isFile() || !recoveryFile.test(entry.name)) continue;
    const info = await stat(join(directory, entry.name)).catch(() => null);
    if (info) used += info.size;
  }
  return used;
}

export async function readBlob(checksum: string): Promise<Buffer> {
  return readFile(objectPath(mediaRoot(), checksum));
}

export async function removeBlob(checksum: string): Promise<void> {
  await unlink(objectPath(mediaRoot(), checksum)).catch((error: unknown) => {
    if (!z.object({ code: z.literal("ENOENT") }).safeParse(error).success) throw error;
  });
}

export async function verifyBlob(checksum: string): Promise<boolean> {
  const file = await hashFile(objectPath(mediaRoot(), checksum));
  return file.checksum === checksum;
}

export function copyBlob(checksum: string, destination: string): Promise<void> {
  return copyFile(objectPath(mediaRoot(), checksum), destination);
}

export async function hashFile(path: string): Promise<{ checksum: string; bytes: bigint }> {
  const hash = createHash("sha256");
  let bytes = 0n;
  for await (const chunk of createReadStream(path)) {
    hash.update(chunk);
    bytes += BigInt(chunk.length);
  }
  return { checksum: hash.digest("hex"), bytes };
}

export async function stageBlob(source: string, checksum: string, bytes: bigint): Promise<void> {
  const root = mediaRoot();
  const target = objectPath(root, checksum);
  let existing = false;
  try {
    existing = (await stat(target)).isFile();
  } catch (error) {
    if (!z.object({ code: z.literal("ENOENT") }).safeParse(error).success) throw error;
  }
  if (existing) {
    const checked = await hashFile(target);
    if (checked.checksum !== checksum || checked.bytes !== bytes) throw new Error("Un objeto existente no coincide con su checksum.");
    return;
  }
  const directory = join(root, "objects", checksum.slice(0, 2));
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const pending = join(directory, `.${randomUUID()}.tmp`);
  const hash = createHash("sha256");
  let size = 0n;
  try {
    await pipeline(createReadStream(source), new Transform({ transform(chunk: Buffer, _encoding, done) {
      hash.update(chunk);
      size += BigInt(chunk.length);
      done(null, chunk);
    } }), createWriteStream(pending, { flags: "wx", mode: 0o600 }));
    if (size !== bytes || hash.digest("hex") !== checksum) throw new Error("El origen cambió durante la preparación.");
    try {
      await link(pending, target);
    } catch (error) {
      if (!z.object({ code: z.literal("EEXIST") }).safeParse(error).success) throw error;
      const checked = await hashFile(target);
      if (checked.checksum !== checksum || checked.bytes !== bytes) throw error;
    }
  } finally {
    await rm(pending, { force: true });
  }
}

export function readRange(header: string, size: number) {
  const parts = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!parts || (!parts[1] && !parts[2]) || !size) return null;
  let end = size - 1;
  if (parts[2]) end = Number(parts[2]);
  if (parts[1]) {
    const start = Number(parts[1]);
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start >= size || end < start) return null;
    return { start, end: Math.min(end, size - 1) };
  }
  if (!Number.isSafeInteger(end) || end <= 0) return null;
  return { start: Math.max(0, size - end), end: size - 1 };
}

export async function streamBlob(request: Request, checksum: string, path: string): Promise<Response | null> {
  const object = objectPath(mediaRoot(), checksum);
  let handle;
  try {
    handle = await open(object, "r");
  } catch (error) {
    if (z.object({ code: z.literal("ENOENT") }).safeParse(error).success) return null;
    throw error;
  }
  return streamFile(request, handle, mediaType(path));
}

export async function streamFile(request: Request, handle: FileHandle, type: string, validators?: { etag: string; modified: Date; download?: string }): Promise<Response> {
  const headers = new Headers({
    "Cache-Control": "private, no-store", "Accept-Ranges": "bytes",
    "Content-Type": type, "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
  });
  try {
    const { size } = await handle.stat();
    let range = request.headers.get("range");
    if (validators) {
      const { etag, modified, download } = validators;
      headers.set("ETag", etag);
      headers.set("Last-Modified", modified.toUTCString());
      if (download) headers.set("Content-Disposition", `attachment; filename="${download}"`);
      const ifRange = request.headers.get("if-range");
      if (ifRange && ifRange !== etag && ifRange !== modified.toUTCString()) range = null;
    }
    if (range) {
      const span = readRange(range, size);
      if (!span) {
        await handle.close();
        headers.set("Content-Range", `bytes */${size}`);
        return new Response(null, { status: 416, headers });
      }
      headers.set("Content-Range", `bytes ${span.start}-${span.end}/${size}`);
      headers.set("Content-Length", String(span.end - span.start + 1));
      if (request.method === "HEAD") {
        await handle.close();
        return new Response(null, { status: 206, headers });
      }
      const stream = Readable.toWeb(handle.createReadStream(span)) as ReadableStream<Uint8Array>;
      return new Response(stream, { status: 206, headers });
    }
    headers.set("Content-Length", String(size));
    if (request.method === "HEAD") {
      await handle.close();
      return new Response(null, { headers });
    }
    const stream = Readable.toWeb(handle.createReadStream()) as ReadableStream<Uint8Array>;
    return new Response(stream, { headers });
  } catch (error) {
    await handle.close();
    throw error;
  }
}
