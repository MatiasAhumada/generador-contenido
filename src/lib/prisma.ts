import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import {
  DATABASE_CONNECTION_TIMEOUT_MS,
  readDatabaseUrl,
} from "@/server/config/environment";

const globalForPrisma = globalThis as { deltaStudioPrisma?: PrismaClient };

export function getPrisma(): PrismaClient {
  if (!globalForPrisma.deltaStudioPrisma) {
    const adapter = new PrismaPg({
      connectionString: readDatabaseUrl(process.env.DATABASE_URL),
      connectionTimeoutMillis: DATABASE_CONNECTION_TIMEOUT_MS,
      // Prisma serializes timestamps as UTC. Keep PostgreSQL's interpretation in sync.
      options: "-c timezone=UTC",
    });

    globalForPrisma.deltaStudioPrisma = new PrismaClient({ adapter });
  }

  return globalForPrisma.deltaStudioPrisma;
}
