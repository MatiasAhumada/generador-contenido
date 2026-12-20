import "dotenv/config";
import { defineConfig } from "prisma/config";
import { readDatabaseUrl } from "./src/server/config/environment";

const prismaConfig = defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations", seed: "node --import tsx src/server/cli/seed.ts" },
});

if ("DATABASE_URL" in process.env) {
  prismaConfig.datasource = { url: readDatabaseUrl(process.env.DATABASE_URL) };
}

export default prismaConfig;
