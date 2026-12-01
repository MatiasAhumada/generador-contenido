import sharp from "sharp";
import { ApiError } from "@/server/errors/api-error";
import { StageFailure } from "@/server/errors/job-errors";
import { notFound } from "@/server/http/route";
import { findPresetMedia, findProjectMedia } from "@/server/repository/preset.repository";
import { findMoodboardMedia } from "@/server/repository/moodboard.repository";
import { readBlob, streamBlob } from "@/server/storage/media";
import { readImage, serveImage } from "@/server/storage/r2";

async function artifactResponse(request: Request, studioId: string, entry: {
  path: string; artifact: { checksum: string; bytes: bigint; remoteKey: string | null; remoteBucket: string | null };
}) {
  const { remoteKey } = entry.artifact;
  if (remoteKey) return serveImage(request, studioId, { ...entry.artifact, remoteKey });
  return await streamBlob(request, entry.artifact.checksum, entry.path) ?? notFound();
}

export async function projectMedia(request: Request, studioId: string, publicId: string, path: string) {
  const entry = await findProjectMedia(studioId, publicId, path);
  if (!entry) notFound();
  return artifactResponse(request, studioId, entry);
}

export async function moodboardMedia(request: Request, studioId: string, key: string, origin: string, axis: string, mini = false) {
  const entry = await findMoodboardMedia(studioId, key, origin, axis.replace(/\.webp$/i, ""));
  if (!entry) notFound();
  if (mini) {
    let source: Buffer;
    if (entry.artifact.remoteKey) {
      try {
        source = await readImage(studioId, entry.artifact.checksum, entry.artifact.remoteKey, entry.artifact.remoteBucket, request.signal);
      } catch (error) {
        request.signal.throwIfAborted();
        if (error instanceof StageFailure && error.code === "R2_OBJECT_MISSING") throw new ApiError(404, error.code, error.message);
        throw new ApiError(503, "R2_UNAVAILABLE", "El almacenamiento de imágenes no está disponible.");
      }
    } else source = await readBlob(entry.artifact.checksum);
    const bytes = await sharp(source, { limitInputPixels: 32_000_000, failOn: "error" }).resize(320, 320, { fit: "inside" }).webp().toBuffer();
    const headers = new Headers({ "Cache-Control": "private, no-store", "Content-Type": "image/webp", "Content-Length": String(bytes.byteLength),
      "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox" });
    if (request.method === "HEAD") return new Response(null, { headers });
    return new Response(new Uint8Array(bytes), { headers });
  }
  if (entry.artifact.remoteKey) return serveImage(request, studioId, { ...entry.artifact, remoteKey: entry.artifact.remoteKey });
  return await streamBlob(request, entry.artifact.checksum, `${axis}.webp`) ?? notFound();
}

export async function presetMedia(request: Request, studioId: string, publicId: string, path?: string) {
  const entry = await findPresetMedia(studioId, publicId, path);
  if (!entry) notFound();
  if (path) return artifactResponse(request, studioId, entry);
  if (!entry.preset.thumbnail) notFound();
  const thumbnail = await findPresetMedia(studioId, publicId, entry.preset.thumbnail);
  if (!thumbnail) notFound();
  return artifactResponse(request, studioId, thumbnail);
}
