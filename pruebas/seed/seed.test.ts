import "dotenv/config";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { test } from "node:test";
import pg from "pg";
import { readDatabaseUrl } from "@/server/config/environment";
import { verifyLegacyPassword } from "@/server/security/legacy-password";

const require = createRequire(import.meta.url);

test("seed crea acceso, conserva cuentas y reset reaplica migraciones y seed", { timeout: 180_000 }, async () => {
  const connection = new URL(readDatabaseUrl(process.env.DATABASE_URL));
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(connection.hostname), "La prueba requiere PostgreSQL local.");
  const databaseName = `delta_seed_test_${randomBytes(8).toString("hex")}`;
  const administration = new URL(connection);
  administration.pathname = "/postgres";
  connection.pathname = `/${databaseName}`;
  const admin = new pg.Client({ connectionString: administration.href });
  const database = new pg.Client({ connectionString: connection.href });
  const manager = process.env.npm_execpath;
  assert.ok(manager, "Ejecutá pnpm test:seed.");
  const environment = {
    ...process.env, DATABASE_URL: connection.href,
  };
  function runNode(args: string[], overrides: Partial<NodeJS.ProcessEnv> = {}) {
    return spawnSync(process.execPath, args, { env: { ...environment, ...overrides }, encoding: "utf8", windowsHide: true, timeout: 60_000 });
  }
  function successful(args: string[], overrides: Partial<NodeJS.ProcessEnv> = {}) {
    const result = runNode(args, overrides);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.ok(!result.stdout.includes("admin123"), "La salida no debe contener la contraseña.");
    return result;
  }
  async function countUsers() {
    const result = await database.query<{ total: number }>('SELECT count(*)::int AS total FROM "User"');
    return result.rows[0].total;
  }
  let created = false;
  await admin.connect();
  try {
    await admin.query(`CREATE DATABASE "${databaseName}"`);
    created = true;
    successful([require.resolve("prisma/build/index.js"), "migrate", "deploy"]);
    await database.connect();
    const migrations = await database.query<{ migration_name: string }>('SELECT migration_name FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name');
    assert.ok(migrations.rowCount);
    successful([manager, "seed"]);
    const first = await database.query<{ id: number; username: string; passwordHash: string; role: string; studioId: string }>(
      'SELECT account.id, account.username, account."passwordHash", account.role, studio.id AS "studioId" FROM "User" account JOIN "Studio" studio ON studio."ownerId" = account.id',
    );
    assert.equal(first.rowCount, 1);
    const account = first.rows[0];
    assert.equal(account.username, "admin");
    assert.equal(account.role, "admin");
    assert.ok(await verifyLegacyPassword("admin123", account.passwordHash));
    assert.notEqual(account.passwordHash, "admin123");

    await database.query('UPDATE "User" SET "displayName" = $1, role = $2, "isActive" = false, "lockedUntil" = $3 WHERE id = $4', ["Nombre conservado", "user", "2099-01-01T00:00:00Z", account.id]);
    const repeated = successful([manager, "seed"], { SEED_PASSWORD: "otra clave de seed Nº8!" });
    assert.ok(repeated.stdout.includes('"creado":false'));
    const preserved = await database.query<{ passwordHash: string; displayName: string; role: string; isActive: boolean; lockedUntil: Date | null }>('SELECT "passwordHash", "displayName", role, "isActive", "lockedUntil" FROM "User" WHERE id = $1', [account.id]);
    assert.equal(preserved.rows[0].passwordHash, account.passwordHash);
    assert.equal(preserved.rows[0].displayName, "Nombre conservado");
    assert.equal(preserved.rows[0].role, "user");
    assert.ok(!preserved.rows[0].isActive);
    assert.ok(preserved.rows[0].lockedUntil);
    assert.equal((await database.query<{ id: string }>('SELECT id FROM "Studio"')).rows[0].id, account.studioId);

    const unrelated = await database.query<{ id: number }>('INSERT INTO "User" (username, "passwordHash", "updatedAt") VALUES ($1, $2, now()) RETURNING id', ["cuenta-conservada", account.passwordHash]);
    successful([manager, "seed"]);
    assert.equal(await countUsers(), 2);
    const redirectedReset = runNode([manager, "reset", "--config=otro.config.ts"]);
    assert.notEqual(redirectedReset.status, 0);
    assert.equal(await countUsers(), 2);
    assert.equal((await database.query('SELECT id FROM "User" WHERE id = $1', [unrelated.rows[0].id])).rowCount, 1);

    const reset = successful([manager, "reset"]);
    assert.ok(reset.stdout.includes('"creado":true'), "El reset debe ejecutar el seed configurado de Prisma.");
    const restored = await database.query<{ username: string; passwordHash: string; role: string; isActive: boolean; lockedUntil: Date | null; studioId: string }>('SELECT account.username, account."passwordHash", account.role, account."isActive", account."lockedUntil", studio.id AS "studioId" FROM "User" account JOIN "Studio" studio ON studio."ownerId" = account.id');
    assert.equal(restored.rowCount, 1);
    assert.equal(restored.rows[0].username, account.username);
    assert.equal(restored.rows[0].role, "admin");
    assert.ok(restored.rows[0].isActive);
    assert.ok(!restored.rows[0].lockedUntil);
    assert.ok(await verifyLegacyPassword("admin123", restored.rows[0].passwordHash));
    assert.deepEqual((await database.query<{ migration_name: string }>('SELECT migration_name FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name')).rows, migrations.rows);
  } finally {
    await database.end();
    if (created) await admin.query(`DROP DATABASE "${databaseName}" WITH (FORCE)`);
    await admin.end();
  }
});
