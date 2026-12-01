import { z } from "zod";
import { getPrisma } from "@/lib/prisma";
import { ApiError } from "@/server/errors/api-error";
import { hashPassword } from "@/server/security/legacy-password";

const operatorInput = z.object({
  username: z.string().trim().min(3).max(32).regex(/^[A-Za-z0-9._-]+$/).transform((value) => value.toLowerCase()),
  displayName: z.string().trim().min(1).max(100),
  password: z.string().min(12).max(1024),
});
const INITIAL_OPERATOR_EXISTS = new ApiError(409, "INITIAL_OPERATOR_EXISTS", "La base ya contiene cuentas o estudios.");

export async function createFirstOperator(rawInput: unknown) {
  const input = operatorInput.parse(rawInput);
  const passwordHash = await hashPassword(input.password);
  return getPrisma().$transaction(async (database) => {
    await database.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('delta-ai-studio-initial-operator'))`;
    const users = await database.user.count();
    const studios = await database.studio.count();
    if (users || studios) throw INITIAL_OPERATOR_EXISTS;
    const user = await database.user.create({
      data: { username: input.username, displayName: input.displayName, passwordHash, role: "admin", studio: { create: {} } },
      select: { id: true, username: true, displayName: true, role: true, studio: { select: { id: true } } },
    });
    if (!user.studio) throw new Error("La cuenta inicial no tiene un estudio asociado.");
    return { usuario: { id: user.id, username: user.username, nombre: user.displayName, rol: user.role }, estudio_id: user.studio.id };
  });
}
