import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import pg from "pg";
import { z } from "zod";
import { getPrisma } from "@/lib/prisma";
import { readDatabaseUrl } from "@/server/config/environment";
import { ensureQaAccount } from "../fixtures/account";

const APP_ROOT = fileURLToPath(new URL("../../", import.meta.url));
const QA_DATABASE = z.string().regex(/^delta_frontend_qa(?:_[a-z0-9_]+)?$/);
const QA_PORT = z.coerce.number().int().min(1024).max(65535);
const QA_ACTION = z.enum(["prepare", "prepare-all", "dev", "start", "browser", "prepare-library", "prepare-styles", "prepare-delivery"]);
const EMPTY_ACCOUNT = { username: "qa-empty", displayName: "Estudio vacío QA", password: "clave sintética vacío Nº0!" };
const require = createRequire(import.meta.url);

function run(command: string, args: string[]): void {
  const result = spawnSync(command, args, { cwd: APP_ROOT, env: process.env, stdio: "inherit", windowsHide: true });
  if (result.error || result.status !== 0) throw new Error(`Falló el paso ${args.join(" ")}.`);
}

function runNode(args: string[]): void {
  run(process.execPath, args);
}

function configureQa(): URL {
  dotenv.config({ path: resolve(APP_ROOT, ".env"), quiet: true });
  const connection = new URL(readDatabaseUrl(process.env.DATABASE_URL));
  if (!["localhost", "127.0.0.1", "[::1]"].includes(connection.hostname)) {
    throw new Error("QA requiere PostgreSQL en loopback.");
  }
  const databaseName = QA_DATABASE.parse(process.env.QA_DATABASE_NAME ?? "delta_frontend_qa");
  const port = QA_PORT.parse(process.env.QA_PORT ?? 3136);
  connection.pathname = `/${databaseName}`;
  const localRoot = resolve(APP_ROOT, ".local", "frontend-qa", databaseName);
  Object.assign(process.env, {
    DATABASE_URL: connection.href,
    STUDIO_IMPORT_DATABASE: databaseName,
    STUDIO_ORIGIN: `http://127.0.0.1:${port}`,
    STUDIO_MEDIA_ROOT: resolve(localRoot, "media"),
    STUDIO_EXPORT_ROOT: resolve(localRoot, "exports"),
    STUDIO_NEXT_DIST_DIR: `.next-fixture/${databaseName}`,
    STUDIO_PROVIDER_MODE: "fixture",
    STUDIO_WRITE_MODE: "live",
    STUDIO_FIXTURE_DELAY_MS: String(z.coerce.number().int().min(0).max(20_000).parse(process.env.QA_FIXTURE_DELAY_MS ?? 750)),
    STUDIO_PROVIDER_ACCOUNTS: "{}",
    STUDIO_SECRET_KEY: process.env.QA_SECRET_KEY ?? "",
    STUDIO_SECRET_FILE: resolve(localRoot, "secrets", "providers.key"),
    PYTHONUTF8: "1",
    R2_ENDPOINT: "",
    R2_ACCESS_KEY_ID: "",
    R2_SECRET_ACCESS_KEY: "",
    R2_BUCKET_NAME: "",
    R2_PUBLIC_URL: "",
    STUDIO_BROWSER_TEST_ORIGIN: `http://127.0.0.1:${port}`,
  });
  mkdirSync(resolve(localRoot, "media"), { recursive: true });
  mkdirSync(resolve(localRoot, "exports"), { recursive: true });
  return connection;
}

async function ensureQaDatabase(connection: URL): Promise<void> {
  const databaseName = QA_DATABASE.parse(connection.pathname.slice(1));
  const administration = new URL(connection);
  administration.pathname = "/postgres";
  const client = new pg.Client({ connectionString: administration.href, connectionTimeoutMillis: 3000 });
  try {
    await client.connect();
    const existing = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [databaseName]);
    if (!existing.rowCount) await client.query(`CREATE DATABASE "${databaseName}"`);
  } finally {
    await client.end();
  }
}

async function ensureEmptyAccount(): Promise<void> {
  const database = getPrisma();
  try {
    await ensureQaAccount(EMPTY_ACCOUNT);
    const accounts = await database.user.findMany({
      select: { username: true, studio: { select: { _count: { select: { projects: true, presets: true } } } } },
      orderBy: { username: "asc" },
    });
    console.log(JSON.stringify({ cuentas: accounts }, null, 2));
  } finally {
    await database.$disconnect();
  }
}

async function prepare(connection: URL): Promise<void> {
  await ensureQaDatabase(connection);
  runNode([require.resolve("prisma/build/index.js"), "migrate", "deploy"]);
  const fixture = resolve(APP_ROOT, ".local", "frontend-qa", connection.pathname.slice(1), "fixture");
  const manifest = resolve(fixture, "manifest.json");
  if (!existsSync(manifest)) run("python", ["pruebas/fase2/crear_fixture.py", fixture]);
  const importer = ["--experimental-sqlite", "--import", "tsx", "src/server/import/cli.ts", "--source", manifest];
  runNode([...importer, "--dry-run", "--check-target"]);
  runNode([...importer, "--apply"]);
  await ensureEmptyAccount();
  console.log(`QA preparado en ${process.env.STUDIO_ORIGIN}. Base: ${connection.pathname.slice(1)}.`);
}

function stopPreparationWorker(worker: ChildProcess): void {
  if (!worker.pid || worker.exitCode != null || worker.signalCode) return;
  if (process.platform === "win32") {
    const outcome = spawnSync("taskkill.exe", ["/PID", String(worker.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
    if (outcome.error) worker.kill();
  } else {
    try { process.kill(-worker.pid, "SIGTERM"); }
    catch { worker.kill(); }
  }
}

async function prepareAll(): Promise<void> {
  const runner = ["--import", "tsx", "pruebas/frontend-fase0/qa.ts"];
  for (const action of ["prepare", "prepare-library"]) runNode([...runner, action]);
  const worker = spawn(process.execPath, ["--import", "tsx", "src/server/worker/main.ts"], { cwd: APP_ROOT, env: process.env, stdio: "inherit", windowsHide: true, detached: process.platform !== "win32" });
  await once(worker, "spawn");
  const stop = () => stopPreparationWorker(worker);
  process.once("SIGINT", stop); process.once("SIGTERM", stop);
  try {
    for (const action of ["prepare-styles", "prepare-delivery"]) runNode([...runner, action]);
  } finally {
    process.off("SIGINT", stop); process.off("SIGTERM", stop); stop();
  }
  console.log(`Fixtures completos en ${process.env.STUDIO_ORIGIN}. El worker temporal terminó; iniciá pnpm qa:dev o pnpm qa:start.`);
}

async function main(): Promise<void> {
  process.chdir(APP_ROOT);
  const action = QA_ACTION.parse(process.argv[2]);
  const connection = configureQa();
  if (action === "prepare-all") {
    await prepareAll();
    return;
  }
  if (action === "prepare-delivery") {
    const { prepareDelivery } = await import("../frontend-fase5/fixture");
    await prepareDelivery();
    return;
  }
  if (action === "prepare-styles") {
    const { prepareStyles } = await import("../frontend-fase4/fixture");
    await prepareStyles();
    return;
  }
  if (action === "prepare-library") {
    const { prepareLibrary } = await import("../frontend-fase2/fixture");
    await prepareLibrary();
    return;
  }
  if (action === "prepare") {
    await prepare(connection);
    return;
  }
  if (action === "browser") {
    const args = ["--import", "tsx", "--test"];
    if (process.env.QA_BROWSER_TEST_NAME) args.push("--test-name-pattern", process.env.QA_BROWSER_TEST_NAME);
    runNode([...args, "pruebas/fase6/studio.test.ts"]);
    return;
  }
  const port = new URL(z.url().parse(process.env.STUDIO_ORIGIN)).port;
  const webArgs = ["--port", port];
  if (action === "start") {
    const directory = z.string().regex(/^\.next(?:-fixture\/[a-z0-9_-]+)?$/).parse(process.env.QA_BUILD_DIR ?? ".next");
    Object.assign(process.env, { NODE_ENV: "production", STUDIO_NEXT_DIST_DIR: directory });
    webArgs.unshift("--production");
  } else {
    Object.assign(process.env, { NODE_ENV: "development" });
  }
  process.argv = [process.execPath, "src/server/worker/dev.ts", ...webArgs];
  await import("../../src/server/worker/dev.ts");
}

main().catch(() => {
  console.error("Falló QA. Revisá el paso anterior, PostgreSQL local, Python y la configuración de .env. No se borraron bases ni datos.");
  process.exitCode = 1;
});
