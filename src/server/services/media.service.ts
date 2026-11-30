import { notFound } from "@/server/http/route";
import { findPresetMedia, findProjectMedia } from "@/server/repository/preset.repository";
import { streamBlob } from "@/server/storage/media";
import { serveImage } from "@/server/storage/r2";

async function artifactResponse(request: Request, studioId: string, entry: {
  path: string; artifact: { checksum: string; bytes: bigint; remoteKey: string | null };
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

export async function presetMedia(request: Request, studioId: string, publicId: string, path?: string) {
  const entry = await findPresetMedia(studioId, publicId, path);
  if (!entry) notFound();
  if (path) return artifactResponse(request, studioId, entry);
  if (!entry.preset.thumbnail) notFound();
  const thumbnail = await findPresetMedia(studioId, publicId, entry.preset.thumbnail);
  if (!thumbnail) notFound();
  return artifactResponse(request, studioId, thumbnail);
}
