import "dotenv/config";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { z } from "zod";
import { readDatabaseUrl } from "@/server/config/environment";
import { readSeedAccount } from "@/server/config/seed";

const require = createRequire(import.meta.url);

function runPrisma(args: string[]): void {
  const result = spawnSync(process.execPath, [require.resolve("prisma/build/index.js"), ...args], { stdio: "inherit", env: process.env, windowsHide: true });
  if (result.error || result.status !== 0) throw new Error("Prisma no completó la operación. No se ejecutaron los pasos siguientes.");
}

try {
  const flags = z.array(z.enum(["--force", "-f"])).max(1).safeParse(process.argv.slice(2));
  if (!flags.success) throw new Error("Usá pnpm reset.");
  readDatabaseUrl(process.env.DATABASE_URL);
  readSeedAccount();
  runPrisma(["migrate", "reset", "--force"]);
  runPrisma(["db", "seed"]);
} catch (failure) {
  if (failure instanceof Error) console.error(failure.message);
  process.exitCode = 1;
}
