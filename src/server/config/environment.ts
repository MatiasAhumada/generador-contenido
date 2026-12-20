import { z } from "zod";

export const DATABASE_CONNECTION_TIMEOUT_MS = 3_000;

const INVALID_DATABASE_URL = "DATABASE_URL debe ser una URL de PostgreSQL con un host.";

const databaseUrlSchema = z.url({
  protocol: /^postgres(?:ql)?$/,
  hostname: /.+/,
});

export function readDatabaseUrl(configuredUrl: string | undefined): string {
  const parsedUrl = databaseUrlSchema.safeParse(configuredUrl);

  if (!parsedUrl.success) {
    throw new Error(INVALID_DATABASE_URL);
  }

  return parsedUrl.data;
}
