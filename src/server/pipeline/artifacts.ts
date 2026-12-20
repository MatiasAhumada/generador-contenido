import { createHash } from "node:crypto";
import { mkdtemp, rm, rmdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ArtifactDraft } from "@/server/domain/job";
import { stageBlob, stageRecoveryBlob } from "@/server/storage/media";
import { r2Configured } from "@/server/storage/r2";

function identifyArtifact(name: string, bytes: Buffer): ArtifactDraft {
  return { name, checksum: createHash("sha256").update(bytes).digest("hex"), bytes: BigInt(bytes.byteLength) };
}

export async function draftArtifact(name: string, bytes: Buffer): Promise<ArtifactDraft> {
  const folder = await mkdtemp(join(tmpdir(), "delta-studio-stage-"));
  const temporary = join(folder, "object");
  try {
    await writeFile(temporary, bytes, { mode: 0o600 });
    const file = identifyArtifact(name, bytes);
    await stageBlob(temporary, file.checksum, file.bytes);
    return file;
  } finally {
    await rm(temporary, { force: true });
    await rmdir(folder);
  }
}

export async function draftImageArtifact(name: string, bytes: Buffer): Promise<ArtifactDraft> {
  if (!r2Configured()) return draftArtifact(name, bytes);
  const folder = await mkdtemp(join(tmpdir(), "delta-studio-image-"));
  const stagingPath = join(folder, "image.webp");
  try {
    await writeFile(stagingPath, bytes, { mode: 0o600 });
    const file = identifyArtifact(name, bytes);
    await stageRecoveryBlob(stagingPath, file.checksum, file.bytes);
    return file;
  } finally {
    await rm(stagingPath, { force: true });
    await rmdir(folder);
  }
}

export function jsonDraft(name: string, data: unknown): Promise<ArtifactDraft> {
  return draftArtifact(name, Buffer.from(JSON.stringify(data, null, 2)));
}
