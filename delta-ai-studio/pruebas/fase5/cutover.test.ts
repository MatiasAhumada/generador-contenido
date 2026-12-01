import assert from "node:assert/strict";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, rmdir, unlink, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";
import axios from "axios";
import { z } from "zod";
import { getPrisma } from "../../src/lib/prisma";

const loopback = "127.0.0.1";
const proxy = new URL(process.env.PHASE5_TEST_ORIGIN ?? `http://${loopback}:3125`);
assert.equal(proxy.hostname, loopback);
const nextPort = z.coerce.number().int().min(1024).max(65535).parse(process.env.PHASE5_TEST_NEXT_PORT ?? 3128);
const database = new URL(z.string().min(1).parse(process.env.DATABASE_URL));
assert.equal(database.hostname, loopback);
assert.equal(decodeURIComponent(database.pathname.slice(1)), process.env.STUDIO_IMPORT_DATABASE);
const nginxPath = z.string().refine(isAbsolute).parse(process.env.PHASE5_TEST_NGINX);
const client = axios.create({ baseURL: proxy.origin, proxy: false, timeout: 15_000, validateStatus: () => true });
const text = z.string();
const keyState = z.object({ cartesia: z.object({ puesta: z.boolean() }), openrouter: z.object({ puesta: z.boolean() }) });
const jobId = z.object({ trabajo_id: z.uuid() });
const state = z.object({ estado_interno: z.string() });
const chat = z.object({ id: z.uuid(), ocupada: z.boolean(), turnos: z.array(z.object({ texto: text, estado: text })) });
const testEnv: NodeJS.ProcessEnv = { ...process.env, STUDIO_PROVIDER_MODE: "fixture", STUDIO_WRITE_MODE: "live",
  NODE_ENV: "production", STUDIO_SECRET_KEY: randomBytes(32).toString("base64"), STUDIO_PROVIDER_ACCOUNTS: "{}", STUDIO_ORIGIN: proxy.origin,
  STUDIO_FIXTURE_DELAY_MS: "80", STUDIO_POLL_MS: "130", NEXT_TELEMETRY_DISABLED: "1",
  R2_ENDPOINT: "", R2_ACCESS_KEY_ID: "", R2_SECRET_ACCESS_KEY: "", R2_BUCKET_NAME: "", R2_PUBLIC_URL: "" };

function processOf(executable: string, args: string[], env = testEnv) {
  const child = spawn(executable, args, { env, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
  child.stdout?.resume();
  child.stderr?.on("data", (chunk: Buffer) => process.stderr.write(chunk));
  return child;
}

async function stop(child?: ChildProcess) {
  if (!child || child.exitCode != null || child.signalCode) return;
  const closed = once(child, "exit");
  child.kill("SIGKILL");
  await closed;
}

async function eventually<T>(read: () => Promise<T>, predicate: (value: T) => boolean) {
  const deadline = Date.now() + 35_000;
  let last;
  while (Date.now() < deadline) {
    last = await read();
    if (predicate(last)) return last;
    await delay(140);
  }
  throw new Error(`No se alcanzó el estado esperado: ${JSON.stringify(last)}`);
}

async function login(username: string, password: string) {
  const credentials = z.object({ csrfToken: text });
  const anonymous = await client.get("/api/csrf");
  const initial = anonymous.headers["set-cookie"]?.[0].split(";")[0];
  const sign = await client.post("/api/login", { username, password }, { headers: { Cookie: initial, Origin: proxy.origin,
    "X-CSRF-Token": credentials.parse(anonymous.data).csrfToken } });
  assert.equal(sign.status, 200);
  const cookie = sign.headers["set-cookie"]?.[0].split(";")[0];
  const active = await client.get("/api/csrf", { headers: { Cookie: cookie } });
  return { Cookie: cookie, Origin: proxy.origin, "X-CSRF-Token": credentials.parse(active.data).csrfToken };
}

test("ensayo de corte detrás de Nginx y paridad operativa de la API", { timeout: 125_000 }, async () => {
  const scratch = await mkdtemp(join(tmpdir(), "delta-phase5-nginx-"));
  const conf = join(scratch, "nginx.conf");
  await mkdir(join(scratch, "logs"));
  await mkdir(join(scratch, "temp"));
  const prefix = `${scratch.replace(/\\/g, "/")}/`;
  const direct = await readFile("despliegue/next/proxy.conf", "utf8");
  const locations = (await readFile("despliegue/next/locations.conf", "utf8"))
    .replace("include /etc/nginx/snippets/delta-studio-next-proxy.conf;", direct);
  const legacy = createServer((_request, response) => response.writeHead(200, { "Content-Type": "application/json" }).end('{"origen":"anterior"}'));
  legacy.listen(0, loopback);
  await once(legacy, "listening");
  const oldPort = z.object({ port: z.number() }).parse(legacy.address()).port;
  const nginx = (...args: string[]) => spawnSync(nginxPath, ["-p", prefix, "-c", "nginx.conf", ...args], { encoding: "utf8", windowsHide: true });
  const configuration = async (target: number) => {
    await writeFile(conf, `worker_processes 1;\npid logs/nginx.pid;\nevents { worker_connections 80; }\nhttp { access_log off; server { listen ${loopback}:${proxy.port};\n${locations.replace("127.0.0.1:3100", `${loopback}:${target}`)}\n} }\n`);
    const verified = nginx("-t");
    assert.equal(verified.status, 0, verified.stderr || verified.error?.message);
  };
  const app = (mode: "live" | "verify") => processOf(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", loopback, "--port", String(nextPort)],
    { ...testEnv, STUDIO_WRITE_MODE: mode });
  const workerProcess = () => processOf(process.execPath, ["--import", "tsx", "src/server/worker/main.ts"]);
  let worker: ChildProcess | undefined;
  let web: ChildProcess | undefined;
  let reverse: ChildProcess | undefined;
  const flip = async (port: number, field: string) => {
    await configuration(port);
    const reload = nginx("-s", "reload");
    assert.equal(reload.status, 0, reload.stderr);
    await eventually(async () => {
      const response = await client.get("/api/health").catch(() => null);
      return response?.data;
    }, (body) => body?.origen === field || body?.service === field);
  };
  try {
    await configuration(oldPort);
    reverse = processOf(nginxPath, ["-p", prefix, "-c", "nginx.conf", "-g", "daemon off;"]);
    await eventually(async () => (await client.get("/api/health").catch(() => null))?.data?.origen, (origin) => origin === "anterior");
    web = app("verify");
    worker = workerProcess();
    await flip(nextPort, "delta-ai-studio");

    const alice = await login("Alice", "clave sintética Nº1!");
    const bob = await login("Bob", "clave sintética Nº2!");
    assert.equal((await client.get("/api/salud")).status, 401);
    assert.equal((await client.get("/api/salud", { headers: bob })).status, 403);
    const operation = await eventually(async () => (await client.get("/api/salud", { headers: alice })).data, (value) => value.worker === "disponible");
    assert.equal(operation.escrituras, "verify");
    assert.ok(!JSON.stringify(operation).includes(process.env.STUDIO_MEDIA_ROOT ?? "unexpected"));
    const blocked = await client.post("/api/proyectos", { nombre: "Bloqueado" }, { headers: alice });
    assert.equal(blocked.status, 503);
    assert.equal(blocked.data.code, "CUTOVER_READ_ONLY");
    assert.equal((await client.get("/a/demo/pasos/assets/v2/uno.png", { headers: alice })).status, 404);
    assert.equal((await client.get("/a/demo/pasos/guion/v1/guion.json", { headers: { ...alice, Range: "bytes=0-2" } })).status, 206);

    await flip(oldPort, "anterior");
    await flip(nextPort, "delta-ai-studio");
    await stop(web);
    web = app("live");
    await eventually(async () => (await client.get("/api/salud", { headers: alice }).catch(() => null))?.data?.escrituras, (mode) => mode === "live");

    const secret = "sk-or-v1-fixture-private-key";
    const updated = await client.put("/api/claves", { openrouter: secret, cartesia: { clave: "fake-tts-private" } }, { headers: alice });
    assert.equal(updated.status, 200);
    assert.ok(keyState.parse(updated.data).openrouter.puesta);
    assert.ok(!JSON.stringify(updated.data).includes(secret));
    assert.ok(!keyState.parse((await client.get("/api/claves", { headers: bob })).data).openrouter.puesta);
    const stored = await getPrisma().providerSecret.findFirstOrThrow({ where: { provider: "openrouter", studio: { owner: { username: "Alice" } } } });
    assert.ok(stored.ciphertext?.startsWith("v1."));
    assert.notEqual(stored.ciphertext, secret);
    assert.equal((await client.post("/api/claves/probar", { codex: true }, { headers: alice })).data.todo_bien, true);
    assert.equal((await client.post("/api/claves/cli/codex/entrar", {}, { headers: alice })).data.intento.estado, "terminal");
    assert.equal((await client.post("/api/claves/cli/codex/codigo", { codigo: "no-se-registra" }, { headers: alice })).status, 409);

    const newProject = await client.post("/api/proyectos", { nombre: `Corte ${Date.now()}`, material: "Un taller comparte herramientas con el barrio." }, { headers: alice });
    assert.equal(newProject.status, 201);
    const pid = z.object({ proyecto: z.object({ id: text }) }).parse(newProject.data).proyecto.id;
    assert.equal((await client.get(`/api/asistente/foto?proyecto=${pid}`, { headers: bob })).status, 404);
    assert.equal((await client.get(`/api/proyectos/${pid}/pestanas/guion`, { headers: alice })).data.pestana, "guion");
    assert.equal((await client.post(`/api/proyectos/${pid}/pestanas/guion/generar`, {}, { headers: alice })).status, 409);
    const origin = await client.post(`/api/proyectos/${pid}/pestanas/origen/generar`, {}, { headers: alice });
    assert.equal(origin.status, 202, JSON.stringify(origin.data));
    const materialId = jobId.parse(origin.data).trabajo_id;
    const material = await eventually(async () => state.parse((await client.get(`/api/trabajos/${materialId}`, { headers: alice })).data),
      (value) => !["queued", "running"].includes(value.estado_interno));
    assert.equal(material.estado_interno, "succeeded");
    const score = await client.post("/api/estadisticas/valoracion", { proyecto: pid, paso: "ingesta", valoracion: "bien", trabajo_id: materialId }, { headers: alice });
    assert.equal(score.status, 200, JSON.stringify(score.data));
    assert.equal(score.data.anotada.valoracion, "bien");
    assert.equal((await client.get("/api/estadisticas?paso=ingesta", { headers: bob })).data.historial.length, 0);
    const note = await client.post(`/api/proyectos/${pid}/feedback`, { paso: "ingesta", ejecutar: false, texto: "Agregar una breve referencia al horario." }, { headers: alice });
    assert.equal(note.status, 202, JSON.stringify(note.data));
    assert.equal(note.data.trabajo_id, null);
    assert.equal(note.data.estado, "obsoleto");
    const narration = await client.post(`/api/proyectos/${pid}/generar`, { tanda: "voz" }, { headers: alice });
    assert.equal(narration.status, 202, JSON.stringify(narration.data));
    const voiceId = jobId.parse(narration.data).trabajo_id;
    const voice = await eventually(async () => state.parse((await client.get(`/api/trabajos/${voiceId}`, { headers: alice })).data),
      (value) => !["queued", "running"].includes(value.estado_interno));
    assert.equal(voice.estado_interno, "succeeded");
    const storyboard = await client.post(`/api/proyectos/${pid}/direccion/proponer`, {}, { headers: alice });
    assert.equal(storyboard.status, 202);
    const proposal = jobId.parse(storyboard.data).trabajo_id;
    const design = await eventually(async () => (await client.get(`/api/trabajos/${proposal}`, { headers: alice })).data,
      (value) => !["queued", "running"].includes(value.estado_interno));
    assert.equal(design.estado_interno, "succeeded", JSON.stringify(design));
    assert.match(design.resultado.plan.S001, /Plano documental/u);
    assert.equal(design.resultado.aplicado, false);

    const created = await client.post("/api/asistente/charlas", {}, { headers: alice });
    assert.equal(created.status, 201);
    const id = chat.parse(created.data).id;
    const conversation = `/api/asistente/charlas/${id}`;
    assert.equal((await client.get(conversation, { headers: bob })).status, 404);
    await stop(worker);
    const pending = await client.post(`${conversation}/mensajes`, { proyecto: pid, texto: `¿Cuál es el estado? token=${secret}` }, { headers: alice });
    assert.equal(pending.status, 202, JSON.stringify(pending.data));
    assert.equal(chat.parse(pending.data).ocupada, true);
    assert.ok(!JSON.stringify(pending.data).includes(secret));
    assert.equal((await client.post(`${conversation}/mensajes`, { texto: "Otra" }, { headers: alice })).status, 409);
    await stop(web);
    web = app("live");
    await eventually(async () => (await client.get(conversation, { headers: alice }).catch(() => null))?.data?.ocupada, Boolean);
    worker = workerProcess();
    const complete = await eventually(async () => chat.parse((await client.get(conversation, { headers: alice })).data), (value) => !value.ocupada);
    assert.equal(complete.turnos.at(-1)?.estado, "listo");
    assert.match(complete.turnos.at(-1)?.texto ?? "", new RegExp(pid));
    const stream = await client.get<string>(text.parse(pending.data.eventos), { headers: alice, responseType: "text" });
    assert.match(stream.data, /event: fin/);
    assert.match(stream.headers["content-type"], /^text\/event-stream/);

    await stop(worker);
    assert.equal((await client.post(`${conversation}/mensajes`, { texto: "Cancelar esta consulta" }, { headers: alice })).status, 202);
    const canceled = await client.post(`${conversation}/cancelar`, {}, { headers: alice });
    assert.equal(canceled.status, 200);
    assert.equal(chat.parse(canceled.data.charla).turnos.at(-1)?.estado, "cancelado");
    assert.equal((await client.delete(conversation, { headers: alice })).status, 200);
    assert.equal((await client.get(conversation, { headers: alice })).status, 404);
    assert.equal((await client.get(`/api/trabajos/${jobId.parse(pending.data).trabajo_id}`, { headers: alice })).status, 404);
    const cleared = await client.put("/api/claves", { openrouter: null }, { headers: alice });
    assert.ok(!keyState.parse(cleared.data).openrouter.puesta);
  } finally {
    await stop(worker);
    await stop(web);
    if (reverse && reverse.exitCode == null && !reverse.signalCode) {
      const closed = once(reverse, "exit");
      const quit = nginx("-s", "quit");
      if (quit.status !== 0) reverse.kill();
      await closed;
    }
    legacy.closeAllConnections();
    await new Promise<void>((resolve) => legacy.close(() => resolve()));
    for (const path of [conf, join(scratch, "logs", "error.log"), join(scratch, "logs", "nginx.pid")]) await unlink(path).catch(() => {});
    await rmdir(join(scratch, "logs")).catch(() => {});
    for (const name of ["client_body_temp", "proxy_temp", "fastcgi_temp", "uwsgi_temp", "scgi_temp"]) await rmdir(join(scratch, "temp", name)).catch(() => {});
    await rmdir(join(scratch, "temp")).catch(() => {});
    await rmdir(scratch).catch(() => {});
    await getPrisma().$disconnect();
  }
});
