import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import axios, { type AxiosResponse } from "axios";
import { z } from "zod";

const baseURL = z.url().parse(process.env.PHASE2_TEST_BASE_URL);
assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(new URL(baseURL).hostname));
const responseClient = axios.create({ baseURL, validateStatus: () => true, proxy: false, maxRedirects: 0 });
const expectedSchema = z.record(z.string(), z.object({
  estados: z.record(z.string(), z.object({ firma: z.string(), estado: z.string() })),
  unidades_obsoletas: z.array(z.string()),
}));
const expectedFile = z.string().min(1).parse(process.env.PHASE2_TEST_EXPECTED);
const expected = expectedSchema.parse(JSON.parse(await readFile(expectedFile, "utf8")));
const object = z.record(z.string(), z.unknown());
const stepSchema = z.object({ id: z.string(), estado: z.string(), firma: z.string(), salidas: object, unidades_obsoletas: z.array(z.string()) });
const projectSchema = z.object({ proyecto: z.object({ id: z.string() }), pasos: z.array(stepSchema) });
const csrfSchema = z.object({ csrfToken: z.string() });

async function signIn(password: string, username?: string) {
  const anonymous = await responseClient.get("/api/csrf");
  assert.equal(anonymous.status, 200);
  const anonymousCookie = anonymous.headers["set-cookie"]?.[0].split(";")[0];
  assert.ok(anonymousCookie);
  const anonymousCsrf = csrfSchema.parse(anonymous.data).csrfToken;
  const invalid = await responseClient.post("/api/login", { password }, { headers: { Cookie: anonymousCookie } });
  assert.equal(invalid.status, 403);
  const result = await responseClient.post("/api/login", { password, username, next: "//otro-host.test" }, {
    headers: { Cookie: anonymousCookie, "X-CSRF-Token": anonymousCsrf },
  });
  assert.equal(result.status, 200, JSON.stringify(result.data));
  const login = z.object({ redirect: z.literal("/"), user: z.object({ username: z.string() }).strict().passthrough() }).parse(result.data);
  assert.ok(!Object.hasOwn(login.user, "passwordHash"));
  const sessionCookie = result.headers["set-cookie"]?.[0].split(";")[0];
  assert.ok(sessionCookie);
  assert.notEqual(sessionCookie, anonymousCookie);
  assert.equal((await responseClient.get("/api/me", { headers: { Cookie: anonymousCookie } })).status, 401);
  const csrf = await responseClient.get("/api/csrf", { headers: { Cookie: sessionCookie } });
  return { Cookie: sessionCookie, "X-CSRF-Token": csrfSchema.parse(csrf.data).csrfToken, Accept: "application/json" };
}

test("fase 2 conserva firmas y aplica el aislamiento y el ciclo de vida por HTTP", async () => {
  for (const path of ["/api/proyectos", "/api/ajustes", "/api/presets-light", "/a/demo/pasos/assets/v2/uno.png"]) {
    assert.equal((await responseClient.get(path)).status, 401);
  }

  const alice = await signIn("clave sintética Nº1!");
  const bob = await signIn("clave sintética Nº2!", "bOB");
  assert.equal((await responseClient.get("/api/_auth", { headers: alice })).headers["x-studio-user"], "Alice");
  for (const [owner, headers] of [["Alice", alice], ["Bob", bob]] as const) {
    const response = await responseClient.get("/api/proyectos/demo", { headers });
    assert.equal(response.status, 200, JSON.stringify(response.data));
    const project = projectSchema.parse(response.data);
    for (const step of project.pasos) {
      const previous = expected[owner].estados[step.id];
      assert.equal(step.firma, previous.firma, `${owner} ${step.id} firma`);
      assert.equal(step.estado, step.id === "assets" ? "obsoleto" : previous.estado, `${owner} ${step.id} estado`);
    }
    const assets = project.pasos.find((step) => step.id === "assets");
    assert.ok(assets);
    assert.deepEqual(assets.unidades_obsoletas, [...new Set([...expected[owner].unidades_obsoletas, "escena:1"])].sort());
    assert.equal(assets.estado, "obsoleto");
    assert.equal(assets.salidas.archivo, "");
    const media = await responseClient.get("/a/demo/pasos/assets/v2/uno.png", { headers, responseType: "text" });
    assert.equal(media.status, 404);
  }

  const settings = await responseClient.put("/api/ajustes", { calidad_imagen: "high", onboarding_visto: false }, { headers: alice });
  assert.equal(settings.status, 200);
  const statistics = await responseClient.get("/api/estadisticas?paso=guion&tamano=200", { headers: alice });
  const parsedStatistics = z.object({ historial: z.array(z.object({ modelo: z.string(), segundos: z.number(), proyecto: z.string() })),
    comparativa: z.array(z.object({ modelo: z.string(), segundos: z.number() })) }).parse(statistics.data);
  assert.deepEqual(parsedStatistics.historial.map((entry) => [entry.modelo, entry.segundos, entry.proyecto]), [["claude-sonnet-4", 12.5, "demo"]]);
  assert.deepEqual(parsedStatistics.comparativa.map((entry) => [entry.modelo, entry.segundos]), [["claude-sonnet-4", 25]]);
  assert.equal((await responseClient.put("/api/ajustes", { onboarding_visto: true }, { headers: { ...alice, Origin: "https://otro-host.test" } })).status, 403);
  assert.deepEqual(z.object({ ajustes: object }).parse((await responseClient.get("/api/ajustes", { headers: bob })).data).ajustes,
    { calidad_imagen: "low", onboarding_visto: false });
  assert.equal((await responseClient.get("/api/recetas", { headers: alice })).status, 200);
  assert.deepEqual(z.object({ recetas: z.array(object) }).parse((await responseClient.get("/api/recetas", { headers: bob })).data).recetas, []);
  assert.equal((await responseClient.get("/api/presets-canal/estilo_fixture/miniatura", { headers: alice })).status, 404);
  assert.equal((await responseClient.get("/api/presets-canal/estilo_fixture/miniatura", { headers: bob })).status, 404);
  const presetList = await responseClient.get("/api/presets-light", { headers: alice });
  assert.equal(presetList.status, 200);
  assert.equal(z.object({ presets: z.array(object) }).parse(presetList.data).presets.length, 1);
  const copied = await responseClient.post("/api/presets-light/estilo_fixture/duplicar", { nombre: "Estilo copiado" }, { headers: alice });
  assert.equal(copied.status, 201, JSON.stringify(copied.data));
  const copiedPreset = z.object({ preset: z.object({ id: z.string(), origen: z.object({ taller: z.string() }) }) }).parse(copied.data).preset;
  assert.notEqual(copiedPreset.origen.taller, "taller_fixture");
  assert.equal((await responseClient.put(`/api/presets-light/${copiedPreset.id}`, { ritmo: "rapido", instrucciones: "", voz: { hueco_minimo: 0 } }, { headers: alice })).status, 200);
  const editedWorkshop = await responseClient.get(`/api/proyectos/${copiedPreset.origen.taller}/pasos/voz`, { headers: alice });
  assert.equal(z.object({ params: object }).parse(editedWorkshop.data).params.hueco_minimo, 0);
  const trashedPreset = await responseClient.delete(`/api/presets-light/${copiedPreset.id}`, { headers: alice });
  assert.equal(z.object({ taller: z.string() }).parse(trashedPreset.data).taller, copiedPreset.origen.taller);
  assert.equal((await responseClient.get(`/api/proyectos/${copiedPreset.origen.taller}`, { headers: alice })).status, 404);

  const seed = await responseClient.post("/api/presets-light/estilo_fixture/video", { nombre: "Proyecto privado", material: "Texto", guion_propio: false }, { headers: alice });
  assert.equal(seed.status, 201, JSON.stringify(seed.data));
  const privateVideo = projectSchema.parse(seed.data);
  assert.equal((await responseClient.get(`/api/proyectos/${privateVideo.proyecto.id}`, { headers: bob })).status, 404);
  assert.equal((await responseClient.post("/api/presets-light/estilo_fixture/video", { nombre: "Bob" }, { headers: bob })).status, 404);

  const history = await responseClient.get("/api/proyectos/demo/pasos/assets/versiones?detalle=1", { headers: alice });
  const versions = z.object({ activa: z.literal(2), versiones: z.array(z.object({ n: z.number() })) }).parse(history.data);
  assert.deepEqual(versions.versiones.map((row) => row.n), [1, 2]);
  const unchanged = await responseClient.put("/api/proyectos/demo/pasos/ingesta/params", { params: { entero_float: 1 } }, { headers: alice });
  assert.equal(z.object({ cambiado: z.boolean() }).parse(unchanged.data).cambiado, false);
  const missing = await responseClient.post("/api/proyectos/demo/pasos/assets/revertir", { version: 77 }, { headers: alice });
  assert.equal(missing.status, 404);
  const reverted = await responseClient.post("/api/proyectos/demo/pasos/assets/revertir", { version: 1 }, { headers: alice });
  assert.equal(reverted.status, 200, JSON.stringify(reverted.data));
  assert.equal(z.object({ activa: z.number() }).parse(reverted.data).activa, 1);

  const duplicate = await responseClient.post("/api/proyectos/demo/duplicar", { nombre: "Duplicado", desde: "voz" }, { headers: alice });
  assert.equal(duplicate.status, 201, JSON.stringify(duplicate.data));
  const result = projectSchema.parse(duplicate.data);
  assert.equal(result.pasos.find((step) => step.id === "voz")?.estado, "pendiente");
  const trash = await responseClient.delete(`/api/proyectos/${result.proyecto.id}`, { headers: alice });
  assert.equal(trash.status, 200);
  const key = z.object({ papelera: z.string() }).parse(trash.data).papelera;
  assert.equal((await responseClient.get(`/api/proyectos/papelera/${key}`, { headers: bob })).status, 404);
  assert.equal((await responseClient.delete(`/api/proyectos/papelera/${key}`, { headers: alice })).status, 409);
  assert.equal((await responseClient.post(`/api/proyectos/papelera/${key}/restaurar`, {}, { headers: alice })).status, 200);
  assert.equal((await responseClient.delete(`/api/proyectos/${result.proyecto.id}`, { headers: alice })).status, 200);
  const secondTrash = await responseClient.get("/api/proyectos/papelera", { headers: alice });
  const secondKey = z.object({ papelera: z.array(z.object({ carpeta: z.string(), id: z.string() })) }).parse(secondTrash.data)
    .papelera.find((row) => row.id === result.proyecto.id)?.carpeta;
  assert.ok(secondKey);
  assert.equal((await responseClient.delete(`/api/proyectos/papelera/${secondKey}?confirmar=true`, { headers: alice })).status, 200);

  assert.equal((await responseClient.post("/api/logout", {}, { headers: alice })).status, 200);
  assert.equal((await responseClient.get("/api/me", { headers: alice })).status, 401);

  const newAnonymous = await responseClient.get("/api/csrf");
  const newCookie = newAnonymous.headers["set-cookie"]?.[0].split(";")[0];
  assert.ok(newCookie);
  const csrfToken = csrfSchema.parse(newAnonymous.data).csrfToken;
  for (let attempt = 0; attempt < 8; attempt++) {
    const denied: AxiosResponse<unknown> = await responseClient.post<unknown>("/api/login", { username: "Alice", password: "credencial de prueba equivocada" }, {
      headers: { Cookie: newCookie, "X-CSRF-Token": csrfToken },
    });
    assert.equal(denied.status, 401);
  }
  const blocked = await responseClient.post("/api/login", { username: "Alice", password: "clave sintética Nº1!" }, {
    headers: { Cookie: newCookie, "X-CSRF-Token": csrfToken },
  });
  assert.equal(blocked.status, 429);
});
