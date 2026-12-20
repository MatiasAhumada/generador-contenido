import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { CodexConnection } from "@/server/providers/codex-connection";
import { connectionActionSchema, generationChoiceSchema } from "@/schemas/connection.schema";
import { chooseShortModel, completeShortSetup } from "@/server/domain/short-setup";

test("Codex UI: acceso por código, cancelación, modelos de la cuenta y cierre aislado", async () => {
  const directory = await mkdtemp(join(tmpdir(), "delta-codex-ui-test-"));
  const previous = process.env.STUDIO_CODEX_BINARY;
  process.env.STUDIO_CODEX_BINARY = resolve("pruebas/shorts/fake-app-server.mjs");
  let closed = false;
  const connection = new CodexConnection(directory, () => { closed = true; });
  try {
    await connection.initialize();
    assert.equal((await connection.read()).conectado, false);
    await connection.start("codigo");
    const pending = await connection.read();
    assert.equal(pending.login?.codigo, "TEST-1234");
    assert.equal(pending.login?.url, "https://auth.openai.com/codex/device");
    await connection.cancel();
    assert.equal((await connection.read()).login, null);
    assert.equal((await connection.read()).conectado, false);
    await connection.start("codigo");
    await connection.read();
    const authenticated = await connection.read();
    assert.equal(authenticated.conectado, true);
    assert.equal(authenticated.login, null);
    assert.equal(authenticated.plan, "plus");
    assert.equal(authenticated.modelos[0].defaultReasoningEffort, "ultra");
    assert.equal(authenticated.modelos[0].supportedReasoningEfforts.length, 2);
    await new Promise((done) => setTimeout(done, 50));
    assert.equal((await connection.read()).error, null, "La notificación tardía de un acceso cancelado no debe romper la sesión nueva.");
    assert.ok(!JSON.stringify(authenticated).includes("private@example.test"));
    await connection.logout();
    assert.equal((await connection.read()).conectado, false);
    const calls = (await readFile(join(directory, "rpc-calls.jsonl"), "utf8")).trim().split("\n").map((line) => JSON.parse(line) as { method: string; params: Record<string, unknown> });
    assert.equal(calls[0].method, "initialize");
    assert.deepEqual(calls[0].params.clientInfo, { name: "delta_ai_studio", title: "Delta Studio", version: "0.1.0" });
    assert.equal(calls[1].method, "initialized");
    assert.ok(calls.some((call) => call.method === "account/login/start" && call.params.type === "chatgptDeviceCode"));
    assert.ok(!calls.some((call) => call.method.startsWith("thread/") || call.method.startsWith("turn/")));
    await connection.start();
    const browser = await connection.read();
    assert.equal(browser.login?.codigo, "");
    assert.equal(browser.login?.url, "https://auth.openai.com/oauth/authorize");
    await connection.cancel();
    await writeFile(join(directory, "bad-auth-url"), "invalid-url-test");
    await assert.rejects(connection.start(), /No se pudo conectar con Codex/);
  } finally {
    connection.close();
    assert.ok(closed);
    if (previous) process.env.STUDIO_CODEX_BINARY = previous;
    else delete process.env.STUDIO_CODEX_BINARY;
    assert.ok(resolve(directory).startsWith(resolve(tmpdir())) && directory.includes("delta-codex-ui-test-"));
    await rm(directory, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
  }
});

test("acciones de conexión y esfuerzos dinámicos conservan validación estricta", () => {
  assert.ok(generationChoiceSchema.safeParse({ modelo: "gpt-6.2-sol", esfuerzo: "ultra" }).success);
  assert.ok(!generationChoiceSchema.safeParse({ modelo: "gpt-6.2-sol", esfuerzo: 'high";rm -rf' }).success);
  assert.ok(!connectionActionSchema.safeParse({ accion: "conectar", studioId: "another-studio" }).success);
  assert.ok(!connectionActionSchema.safeParse({ accion: "clave", proveedor: "codex", clave: "1234" }).success);
  assert.ok(!connectionActionSchema.safeParse({ accion: "tarifa", valor: "0.00003" }).success, "La conexión ya no acepta configuración de tarifas.");
});

test("la configuración real incompleta bloquea generar; las claves del servidor y los esfuerzos se respetan", () => {
  const disconnected = { conectado: false, modelos: [], plan: null, login: null, error: null };
  const missing = completeShortSetup({ simulado: false, codex: disconnected, cartesia: false, openrouter: false, almacen: false });
  assert.equal(missing.listo, false);
  assert.deepEqual(missing.pendientes.map((entry) => entry.id), ["codex", "cartesia", "openrouter", "almacen"]);
  assert.throws(() => chooseShortModel(missing, {}), /Antes de generar falta/);
  const connected = { ...disconnected, conectado: true, modelos: [{ model: "gpt-6.2-sol", displayName: "Sol", description: "", defaultReasoningEffort: "ultra", isDefault: true,
    supportedReasoningEfforts: [{ reasoningEffort: "ultra", description: "" }] }] };
  const ready = completeShortSetup({ simulado: false, codex: connected, cartesia: true, openrouter: true, almacen: false });
  assert.equal(ready.listo, true, "Con las tres conexiones listas no se necesita configurar una tarifa.");
  assert.equal(completeShortSetup(ready, true).listo, false, "Las claves cifradas requieren el almacén aunque estén guardadas.");
  assert.deepEqual(chooseShortModel(ready, {}), { modelo: "gpt-6.2-sol", esfuerzo: "ultra" });
  assert.throws(() => chooseShortModel(ready, { esfuerzo: "low" }), /no está disponible/);
  assert.throws(() => chooseShortModel(ready, { modelo: "gpt-missing" }), /modelo disponible/);
  const fixture = completeShortSetup({ ...missing, simulado: true });
  assert.equal(fixture.listo, false);
  assert.ok(fixture.pendientes.length > 0, "La simulación no debe inventar conexiones reales.");
});
