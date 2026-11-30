import { createHash } from "node:crypto";
import { mkdtemp, rm, rmdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ArtifactDraft } from "@/server/domain/job";
import { stageBlob } from "@/server/storage/media";

export async function draftArtifact(name: string, bytes: Buffer): Promise<ArtifactDraft> {
  const folder = await mkdtemp(join(tmpdir(), "delta-studio-stage-"));
  const temporary = join(folder, "object");
  try {
    await writeFile(temporary, bytes, { mode: 0o600 });
    const file = { name, checksum: createHash("sha256").update(bytes).digest("hex"), bytes: BigInt(bytes.byteLength) };
    await stageBlob(temporary, file.checksum, file.bytes);
    return file;
  } finally {
    await rm(temporary, { force: true });
    await rmdir(folder);
  }
}

export function jsonDraft(name: string, data: unknown): Promise<ArtifactDraft> {
  return draftArtifact(name, Buffer.from(JSON.stringify(data, null, 2)));
}
