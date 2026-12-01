import type { Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";

export async function writeStudio<T>(studioId: string, operation: (transaction: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  return getPrisma().$transaction(async (transaction) => {
    await transaction.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${studioId}, 0))`;
    return operation(transaction);
  });
}
