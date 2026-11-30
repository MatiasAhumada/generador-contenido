import { getPrisma } from "@/lib/prisma";
import { writeStudio } from "./studio.repository";

export function providerSecrets(studioId: string) {
  return getPrisma().providerSecret.findMany({ where: { studioId }, select: { provider: true, ciphertext: true } });
}

export function storeProviderSecrets(studioId: string, secrets: { provider: string; ciphertext: string | null }[]) {
  return writeStudio(studioId, async (database) => {
    for (const { provider, ciphertext } of secrets) {
      await database.providerSecret.upsert({ where: { studioId_provider: { studioId, provider } },
        create: { studioId, provider, ciphertext }, update: { ciphertext } });
    }
  });
}
