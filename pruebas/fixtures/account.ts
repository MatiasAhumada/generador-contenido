import { getPrisma } from "@/lib/prisma";
import { hashPassword } from "@/server/security/legacy-password";

export async function ensureQaAccount(account: { username: string; displayName: string; password: string }) {
  const database = getPrisma();
  const existing = await database.user.findUnique({ where: { username: account.username }, include: { studio: true } });
  if (existing) {
    if (!existing.studio) throw new Error("La cuenta sintética requiere su propio estudio.");
    return existing.studio;
  }
  const created = await database.user.create({
    data: { username: account.username, displayName: account.displayName, passwordHash: await hashPassword(account.password), studio: { create: {} } },
    include: { studio: true },
  });
  if (!created.studio) throw new Error("No se pudo preparar el estudio sintético.");
  return created.studio;
}
