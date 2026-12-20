import type { Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";
import { operatorAccountSchema, seedOperatorAccountSchema } from "@/schemas/operator-account.schema";
import { ApiError } from "@/server/errors/api-error";
import { hashPassword } from "@/server/security/legacy-password";

const INITIAL_OPERATOR_EXISTS = new ApiError(409, "INITIAL_OPERATOR_EXISTS", "La base ya contiene cuentas o estudios.");
const operatorSelection = { id: true, username: true, displayName: true, role: true, studio: { select: { id: true } } } satisfies Prisma.UserSelect;

async function lockOperatorCreation(database: Prisma.TransactionClient): Promise<void> {
  await database.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext('delta-ai-studio-initial-operator'))`;
}

async function insertOperator(database: Prisma.TransactionClient, input: { username: string; displayName: string; password: string }) {
  return database.user.create({
    data: { username: input.username, displayName: input.displayName, passwordHash: await hashPassword(input.password), role: "admin", studio: { create: {} } },
    select: operatorSelection,
  });
}

function operatorView(user: { id: number; username: string; displayName: string | null; role: string; studio: { id: string } | null }) {
  if (!user.studio) throw new Error("La cuenta inicial no tiene un estudio asociado.");
  return { usuario: { id: user.id, username: user.username, nombre: user.displayName, rol: user.role }, estudio_id: user.studio.id };
}

export async function createFirstOperator(rawInput: unknown) {
  const input = operatorAccountSchema.parse(rawInput);
  return getPrisma().$transaction(async (database) => {
    await lockOperatorCreation(database);
    const users = await database.user.count();
    const studios = await database.studio.count();
    if (users || studios) throw INITIAL_OPERATOR_EXISTS;
    return operatorView(await insertOperator(database, input));
  });
}

export async function seedOperator(rawInput: unknown) {
  const input = seedOperatorAccountSchema.parse(rawInput);
  return getPrisma().$transaction(async (database) => {
    await lockOperatorCreation(database);
    const existing = await database.user.findUnique({ where: { username: input.username }, select: operatorSelection });
    if (existing) return { creado: false, ...operatorView(existing) };
    return { creado: true, ...operatorView(await insertOperator(database, input)) };
  });
}
