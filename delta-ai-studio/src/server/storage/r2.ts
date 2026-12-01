import { createHash } from "node:crypto";
import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { z } from "zod";
import { StageFailure } from "@/server/errors/job-errors";
import { ApiError } from "@/server/errors/api-error";
import { readRange } from "./media";

const location = z.object({ endpoint: z.url(), key: z.string().min(1), secret: z.string().min(1),
  bucket: z.string().regex(/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/), publicUrl: z.url().optional() });
type R2Settings = { endpoint: string; key: string; secret: string; bucket: string; publicUrl?: string };
const remoteMissing = z.object({ $metadata: z.object({ httpStatusCode: z.literal(404) }) });
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;

function configuration() {
  const env = process.env;
  if (![env.R2_ENDPOINT, env.R2_ACCESS_KEY_ID, env.R2_SECRET_ACCESS_KEY, env.R2_BUCKET_NAME, env.R2_PUBLIC_URL].some(Boolean)) return null;
  const settings = location.safeParse({ endpoint: env.R2_ENDPOINT, key: env.R2_ACCESS_KEY_ID, secret: env.R2_SECRET_ACCESS_KEY,
    bucket: env.R2_BUCKET_NAME, publicUrl: env.R2_PUBLIC_URL || undefined });
  if (!settings.success) throw new StageFailure("R2_CONFIG_INCOMPLETE", "Completá la configuración privada de R2.");
  const url = new URL(settings.data.endpoint);
  const testEndpoint = env.STUDIO_PROVIDER_MODE === "fixture" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !testEndpoint) throw new StageFailure("R2_CONFIG_INCOMPLETE", "R2 requiere un endpoint HTTPS.");
  return settings.data;
}

export function r2State() {
  try { return configuration() ? "configurado" : "local"; }
  catch { return "incompleto"; }
}

export function r2Configured(): boolean {
  return Boolean(configuration());
}

export function r2BucketName(): string | null {
  return configuration()?.bucket ?? null;
}

function connect(settings: R2Settings) {
  return new S3Client({ region: "auto", endpoint: settings.endpoint, forcePathStyle: true, maxAttempts: 2,
    requestChecksumCalculation: "WHEN_REQUIRED", responseChecksumValidation: "WHEN_REQUIRED",
    credentials: { accessKeyId: settings.key, secretAccessKey: settings.secret } });
}

function scopedKey(studioId: string, checksum: string): string {
  const studio = createHash("sha256").update(studioId).digest("hex");
  return `delta-studio/${studio}/images/${checksum}.webp`;
}

export async function putImage(studioId: string, checksum: string, data: Buffer, signal: AbortSignal): Promise<{ key: string; bucket: string } | undefined> {
  const settings = configuration();
  if (!settings) return undefined;
  const key = scopedKey(studioId, checksum);
  const client = connect(settings);
  try {
    await client.send(new PutObjectCommand({ Bucket: settings.bucket, Key: key,
      Body: data, ContentLength: data.byteLength, ContentType: "image/webp", CacheControl: "private, no-store" }),
    { abortSignal: AbortSignal.any([signal, AbortSignal.timeout(45_000)]) });
    return { key, bucket: settings.bucket };
  } catch {
    signal.throwIfAborted();
    throw new StageFailure("R2_UPLOAD_FAILED", "No se pudo publicar la imagen en R2.");
  } finally {
    client.destroy();
  }
}

export async function readImage(studioId: string, checksum: string, key: string, bucket: string | null, signal: AbortSignal): Promise<Buffer> {
  const settings = configuration();
  if (!settings) throw new StageFailure("R2_CONFIG_INCOMPLETE", "Falta el acceso privado al objeto de R2.");
  if (bucket !== settings.bucket || key !== scopedKey(studioId, checksum)) throw new StageFailure("R2_OBJECT_MISSING", "La imagen no pertenece al bucket activo.");
  const client = connect(settings);
  try {
    const image = await client.send(new GetObjectCommand({ Bucket: settings.bucket, Key: key }),
      { abortSignal: AbortSignal.any([signal, AbortSignal.timeout(45_000)]) });
    if (!image.Body || !image.ContentLength || image.ContentLength > MAX_IMAGE_BYTES) throw new Error("Invalid image size");
    const bytes = Buffer.from(await image.Body.transformToByteArray());
    if (createHash("sha256").update(bytes).digest("hex") !== checksum) throw new Error("Invalid image checksum");
    return bytes;
  } catch (error) {
    signal.throwIfAborted();
    if (remoteMissing.safeParse(error).success) throw new StageFailure("R2_OBJECT_MISSING", "Falta la imagen registrada en R2.");
    throw new StageFailure("R2_READ_FAILED", "No se pudo recuperar la imagen de R2.");
  } finally {
    client.destroy();
  }
}

export async function readImageByChecksum(studioId: string, checksum: string, signal: AbortSignal): Promise<Buffer> {
  const key = scopedKey(studioId, checksum);
  const settings = configuration();
  if (!settings) throw new StageFailure("R2_CONFIG_INCOMPLETE", "Falta el acceso privado al objeto de R2.");
  return readImage(studioId, checksum, key, settings.bucket, signal);
}

export async function serveImage(request: Request, studioId: string, artifact: { checksum: string; bytes: bigint; remoteKey: string; remoteBucket: string | null }): Promise<Response> {
  const size = Number(artifact.bytes);
  const headers = new Headers({ "Cache-Control": "private, no-store", "Accept-Ranges": "bytes",
    "Content-Type": "image/webp", "X-Content-Type-Options": "nosniff" });
  const range = request.headers.get("range");
  const span = range ? readRange(range, size) : null;
  if (range && !span) {
    headers.set("Content-Range", `bytes */${size}`);
    return new Response(null, { status: 416, headers });
  }
  try {
    const content = await readImage(studioId, artifact.checksum, artifact.remoteKey, artifact.remoteBucket, request.signal);
    if (span) {
      headers.set("Content-Range", `bytes ${span.start}-${span.end}/${size}`);
      headers.set("Content-Length", String(span.end - span.start + 1));
      return new Response(request.method === "HEAD" ? null : new Uint8Array(content.subarray(span.start, span.end + 1)), { status: 206, headers });
    }
    headers.set("Content-Length", String(content.byteLength));
    return new Response(request.method === "HEAD" ? null : new Uint8Array(content), { headers });
  } catch (error) {
    if (error instanceof StageFailure && error.code === "R2_OBJECT_MISSING") throw new ApiError(404, error.code, error.message);
    throw new ApiError(503, "R2_UNAVAILABLE", "El almacenamiento de imágenes no está disponible.");
  }
}
