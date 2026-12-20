import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { providerEncryptionKey } from "@/server/security/local-secret-store";
import { openSecret, sealSecret } from "@/server/security/provider-secret";

test("el almacén local persiste y otro proceso puede abrir la misma clave cifrada", async () => {
  const root = await mkdtemp(join(tmpdir(), "delta-local-keys-"));
  const previous = { key: process.env.STUDIO_SECRET_KEY, file: process.env.STUDIO_SECRET_FILE };
  delete process.env.STUDIO_SECRET_KEY;
  process.env.STUDIO_SECRET_FILE = join(root, "keys", "providers.key");
  try {
    const first = providerEncryptionKey();
    const encrypted = sealSecret("synthetic-private-key", "studio-local", "cartesia");
    assert.equal(openSecret(encrypted, "studio-local", "cartesia"), "synthetic-private-key");
    assert.equal(providerEncryptionKey().toString("hex"), first.toString("hex"));
    assert.equal((await readFile(process.env.STUDIO_SECRET_FILE, "utf8")).trim(), first.toString("base64"));
    const script = "import {openSecret} from './src/server/security/provider-secret.ts';const v=openSecret(process.env.TEST_SEALED,'studio-local','cartesia');if(v!=='synthetic-private-key')process.exit(1);console.log('recovered');";
    const other = spawnSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", script], { cwd: process.cwd(), env: { ...process.env, TEST_SEALED: encrypted }, encoding: "utf8", windowsHide: true });
    assert.equal(other.status, 0, other.stderr);
    assert.equal(other.stdout.trim(), "recovered");
    assert.throws(() => openSecret(encrypted, "another-studio", "cartesia"));
    process.env.STUDIO_SECRET_KEY = "invalid-configured-key";
    assert.throws(() => providerEncryptionKey(), /no es válida/);
  } finally {
    if (previous.key) process.env.STUDIO_SECRET_KEY = previous.key;
    else delete process.env.STUDIO_SECRET_KEY;
    if (previous.file) process.env.STUDIO_SECRET_FILE = previous.file;
    else delete process.env.STUDIO_SECRET_FILE;
    assert.ok(resolve(root).startsWith(resolve(tmpdir())) && root.includes("delta-local-keys-"));
    await rm(root, { recursive: true, force: true });
  }
});
