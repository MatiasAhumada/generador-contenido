import assert from "node:assert/strict";
import { test } from "node:test";
import { connectionSetupSchema } from "@/schemas/connection.schema";
import { detailSchema } from "@/components/studio/api";
import { createdShortSchema } from "@/components/studio/shorts-api";
import { shortHttp as client, shortLogin } from "../fixtures/short-http";

test("inicio único: conexiones privadas, CSRF, claves ocultas y modelo/esfuerzo persistidos", async () => {
  assert.equal((await client.get("/api/shorts/setup")).status, 401);
  const admin = await shortLogin("admin", "admin123");
  const bob = await shortLogin("Bob", "clave sintética Nº2!");
  const read = async (headers: Record<string, string>) => connectionSetupSchema.parse((await client.get("/api/shorts/setup", { headers })).data);
  const initial = await read(admin);
  assert.ok(initial.simulado, "Las pruebas usan proveedores simulados.");
  const foreign = await read(bob);
  assert.equal((await client.post("/api/shorts/setup", { accion: "conectar" }, { headers: { Cookie: admin.Cookie } })).status, 403);
  assert.equal((await client.post("/api/shorts/setup", { accion: "conectar", studioId: "another" }, { headers: admin })).status, 400);
  await client.post("/api/shorts/setup", { accion: "desconectar" }, { headers: admin });
  const start = await client.post("/api/shorts/setup", { accion: "conectar" }, { headers: admin });
  assert.equal(start.status, 200);
  assert.ok(connectionSetupSchema.parse(start.data).codex.login?.codigo);
  await client.post("/api/shorts/setup", { accion: "cancelar" }, { headers: admin });
  assert.equal((await read(admin)).codex.login, null);
  await client.post("/api/shorts/setup", { accion: "conectar" }, { headers: admin });
  await client.post("/api/shorts/setup", { accion: "completar_simulacion" }, { headers: admin });
  assert.ok((await read(admin)).codex.conectado);
  assert.equal((await read(bob)).codex.conectado, foreign.codex.conectado);
  for (const provider of ["cartesia", "openrouter"]) {
    const secret = `fixture-ui-${provider}-not-a-real-key`;
    const saved = await client.post("/api/shorts/setup", { accion: "clave", proveedor: provider, clave: secret }, { headers: admin });
    assert.equal(saved.status, 200, JSON.stringify(saved.data));
    assert.ok(!JSON.stringify(saved.data).includes(secret));
  }
  assert.ok((await read(admin)).listo, "La clave de Cartesia alcanza sin configurar una tarifa.");
  assert.equal((await client.post("/api/shorts/setup", { accion: "tarifa", valor: "0.00003" }, { headers: admin })).status, 400);
  const request = { idea: `Modelo y esfuerzo de una historia ${Date.now()}`, duracion: 30, estilo: "editorial", modelo: "gpt-6.2-sol", esfuerzo: "xhigh" };
  const created = await client.post("/api/shorts", request, { headers: admin });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  const id = createdShortSchema.parse(created.data).proyecto.id;
  const detail = detailSchema.parse((await client.get(`/api/proyectos/${id}`, { headers: admin })).data);
  const script = detail.pasos.find((step) => step.id === "guion");
  assert.equal(script?.params.modelo, request.modelo);
  assert.equal(script?.params.esfuerzo, request.esfuerzo);
  assert.equal((await client.post("/api/shorts", { ...request, esfuerzo: "low" }, { headers: admin })).status, 400);
  assert.equal((await client.post("/api/shorts", { ...request, modelo: "gpt-missing" }, { headers: admin })).status, 409);
});
