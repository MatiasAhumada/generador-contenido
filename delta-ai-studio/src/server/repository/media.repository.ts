import { getPrisma } from "@/lib/prisma";
import { removeBlob } from "@/server/storage/media";
import { r2BucketName } from "@/server/storage/r2";

async function removeRemoteBackedCopies(checksums: string[]): Promise<void> {
  const unique = [...new Set(checksums)];
  if (!unique.length) return;
  const bucket = r2BucketName();
  if (!bucket) return;
  const [remote, localReferences] = await Promise.all([
    getPrisma().mediaArtifact.findMany({
      where: { checksum: { in: unique }, remoteKey: { not: null }, remoteBucket: bucket }, select: { checksum: true },
    }),
    getPrisma().mediaArtifact.findMany({
      where: { checksum: { in: unique }, OR: [{ remoteKey: null }, { remoteBucket: null }, { remoteBucket: { not: bucket } }],
        AND: [{ OR: [{ projects: { some: {} } }, { versions: { some: {} } }, { presets: { some: {} } }, { moodboards: { some: {} } }] }] },
      select: { checksum: true },
    }),
  ]);
  const locallyRequired = new Set(localReferences.map((entry) => entry.checksum));
  for (const checksum of new Set(remote.map((entry) => entry.checksum))) {
    if (!locallyRequired.has(checksum)) await removeBlob(checksum);
  }
}

export function cleanupRemoteMediaCopies(checksums: string[]): Promise<void> {
  return removeRemoteBackedCopies(checksums);
}

export async function cleanupAllRemoteMediaCopies(): Promise<void> {
  const bucket = r2BucketName();
  if (!bucket) return;
  const rows = await getPrisma().mediaArtifact.findMany({
    where: { remoteKey: { not: null }, remoteBucket: bucket }, select: { checksum: true }, distinct: ["checksum"],
  });
  await removeRemoteBackedCopies(rows.map((entry) => entry.checksum));
}
