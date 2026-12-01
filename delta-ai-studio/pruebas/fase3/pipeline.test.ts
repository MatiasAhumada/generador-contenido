import assert from "node:assert/strict";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm, rmdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { test } from "node:test";
import axios from "axios";
import { z } from "zod";
import { getPrisma } from "../../src/lib/prisma";

const origin = new URL(z.url().parse(process.env.PHASE3_TEST_ORIGIN ?? "http://127.0.0.1:3120"));
assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(origin.hostname));
const database = new URL(z.string().min(1).parse(process.env.DATABASE_URL));
assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(database.hostname));
assert.equal(decodeURIComponent(database.pathname.slice(1)), process.env.STUDIO_IMPORT_DATABASE);
const client = axios.create({ baseURL: origin.origin, proxy: false, validateStatus: () => true, timeout: 20_000, maxRedirects: 0 });
const csrfValue = z.object({ csrfToken: z.string() });
const jobId = z.object({ trabajo_id: z.uuid() });
const projectId = z.object({ proyecto: z.object({ id: z.string() }) });
const statusShape = z.object({
  estado: z.string(), estado_interno: z.string(), paso: z.string().nullable(),
  intento: z.number(), resultado: z.record(z.string(), z.unknown()).nullable(),
});
const dataMap = z.record(z.string(), z.unknown());
const shape = z.object({ pasos: z.array(z.object({ id: z.string(), estado: z.string(), version: z.number().nullable(), salidas: dataMap })) });
const prefix = Date.now().toString(36);
const idea = "Una historia breve sobre las herramientas del barrio.\n\nEl taller abre temprano y presta herramientas a sus vecinos.";
const env = { ...process.env, STUDIO_ORIGIN: origin.origin, STUDIO_PROVIDER_MODE: "fixture",
  STUDIO_LEASE_MS: "2400", STUDIO_HEARTBEAT_MS: "300", STUDIO_POLL_MS: "120", STUDIO_FIXTURE_DELAY_MS: "730",
  NEXT_TELEMETRY_DISABLED: "1", NODE_OPTIONS: "--trace-deprecation" };

function launch(args: string[]): ChildProcess {
  const child = spawn(process.execPath, args, { env, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  child.stdout?.on("data", () => {});
  child.stderr?.on("data", (chunk: Buffer) => process.stderr.write(chunk));
  return child;
}

function next(): ChildProcess {
  return launch(["node_modules/next/dist/bin/next", "start", "--hostname", origin.hostname, "--port", origin.port]);
}

function worker(): ChildProcess {
  return launch(["--import", "tsx", "src/server/worker/main.ts"]);
}

async function stop(child?: ChildProcess): Promise<void> {
  if (!child || child.exitCode != null || child.signalCode) return;
  const exited = once(child, "exit");
  child.kill("SIGKILL");
  await exited;
}

async function until<T>(read: () => Promise<T>, accepts: (value: T) => boolean, message: string): Promise<T> {
  const deadline = Date.now() + 25_000;
  let last;
  while (Date.now() < deadline) {
    last = await read();
    if (accepts(last)) return last;
    await wait(85);
  }
  throw new Error(`${message} ${JSON.stringify(last)}`);
}

async function ready() {
  await until(
    async () => (await client.get("/api/health", { timeout: 1200 }).catch(() => ({ status: 0 }))).status,
    (status) => status === 200, "Next no arrancó.",
  );
}

async function login(password: string, username: string) {
  const initial = await client.get("/api/csrf");
  const cookie = initial.headers["set-cookie"]?.[0].split(";")[0];
  assert.ok(cookie);
  const login = await client.post("/api/login", { password, username }, {
    headers: { Cookie: cookie, "X-CSRF-Token": csrfValue.parse(initial.data).csrfToken },
  });
  assert.equal(login.status, 200);
  const active = login.headers["set-cookie"]?.[0].split(";")[0];
  assert.ok(active);
  const token = await client.get("/api/csrf", { headers: { Cookie: active } });
  return { Cookie: active, "X-CSRF-Token": csrfValue.parse(token.data).csrfToken, Accept: "application/json" };
}

function frames(text: string) {
  return text.split("\n\n").flatMap((frame) => {
    const match = /id: (\d+)\nevent: (\w+)\ndata: (.+)/.exec(frame);
    if (!match) return [];
    return [{ id: Number(match[1]), event: match[2], data: dataMap.parse(JSON.parse(match[3])) }];
  });
}

async function inspectWav(bytes: Buffer): Promise<void> {
  const folder = await mkdtemp(join(tmpdir(), "delta-phase3-audio-"));
  const path = join(folder, "voice.wav");
  try {
    await writeFile(path, bytes);
    const output = spawnSync(process.env.PHASE3_TEST_FFPROBE ?? "ffprobe", [
      "-v", "error", "-show_entries", "stream=sample_rate,channels,codec_name", "-of", "json", path,
    ], { encoding: "utf8", windowsHide: true });
    assert.equal(output.status, 0, output.stderr);
    const streams = z.object({ streams: z.array(z.object({ codec_name: z.string(), sample_rate: z.string(), channels: z.number() })) }).parse(JSON.parse(output.stdout));
    assert.deepEqual(streams.streams, [{ codec_name: "pcm_s16le", sample_rate: "44100", channels: 1 }]);
  } finally {
    await rm(path, { force: true });
    await rmdir(folder);
  }
}

test("pipeline por HTTP con reinicios, leases, voz, presupuesto y SSE", { timeout: 110_000 }, async () => {
  let api: ChildProcess | undefined;
  let processor: ChildProcess | undefined;
  try {
    api = next();
    await ready();
    const alice = await login("clave sintética Nº1!", "Alice");
    const bob = await login("clave sintética Nº2!", "Bob");
    const read = async (id: string) => statusShape.parse((await client.get(`/api/trabajos/${id}`, { headers: alice })).data);
    const done = async (id: string) => until(() => read(id), (job) => !["queued", "running"].includes(job.estado_interno), "Trabajo sin fin");
    const create = async (tail: string) => {
      const response = await client.post("/api/proyectos", {
        nombre: `Fase tres ${prefix} ${tail}`, material: idea, duracion_objetivo_s: 24, modelo: "gpt-6-luna", esfuerzo: "low",
      }, { headers: alice });
      assert.equal(response.status, 201, JSON.stringify(response.data));
      return projectId.parse(response.data).proyecto.id;
    };
    const enqueue = async (pid: string, body: object, key?: string) => {
      const headers = { ...alice };
      const command = await client.post(`/api/proyectos/${pid}/generar`, body, { headers: { ...headers, "Idempotency-Key": key } });
      assert.equal(command.status, 202, JSON.stringify(command.data));
      return jobId.parse(command.data).trabajo_id;
    };

    assert.equal((await client.put("/api/coste/tarifas", { tts: { usd_por_caracter: "0.0001" } }, { headers: alice })).status, 200);
    const pid = await create("recorrido");
    const planned = await client.get(`/api/proyectos/${pid}/generar`, { headers: alice });
    assert.equal(planned.status, 200, JSON.stringify(planned.data));
    assert.deepEqual(z.object({ pasos: z.array(z.string()) }).parse(planned.data).pasos, ["ingesta", "brief", "guion", "voz", "revision_audio"]);
    const before = shape.parse((await client.get(`/api/proyectos/${pid}`, { headers: alice })).data);
    assert.ok(before.pasos.every((step) => step.version == null));
    assert.equal((await client.put(`/api/proyectos/${pid}/coste/presupuesto`, { usd: 0 }, { headers: alice })).status, 200);
    assert.equal((await client.post(`/api/proyectos/${pid}/generar`, {}, { headers: alice })).status, 409);
    assert.equal((await client.put(`/api/proyectos/${pid}/coste/presupuesto`, { usd: 20 }, { headers: alice })).status, 200);

    const key = `phase3-${prefix}`;
    const id = await enqueue(pid, {}, key);
    assert.equal(await enqueue(pid, {}, key), id);
    const incompatible = await client.post(`/api/proyectos/${pid}/generar`, {}, { headers: alice });
    assert.equal(incompatible.status, 409);
    const mutation = await client.put(`/api/proyectos/${pid}/pasos/ingesta/params`, { params: { texto: "cambio" } }, { headers: alice });
    assert.equal(mutation.status, 409);
    assert.equal((await client.get(`/api/trabajos/${id}`, { headers: bob })).status, 404);
    assert.equal((await client.get(`/api/trabajos/${id}/eventos`, { headers: bob })).status, 404);
    await stop(api);
    api = next();
    await ready();
    assert.equal((await read(id)).estado_interno, "queued");

    processor = worker();
    await until(() => read(id), (job) => job.estado_interno === "running" && job.paso === "guion", "No comenzó la redacción");
    await stop(processor);
    processor = worker();
    const completed = await done(id);
    assert.equal(completed.estado_interno, "succeeded", JSON.stringify(completed));
    assert.equal(completed.intento, 2);
    const after = shape.parse((await client.get(`/api/proyectos/${pid}`, { headers: alice })).data);
    for (const step of after.pasos.slice(0, 5)) {
      assert.equal(step.estado, "listo", step.id);
      assert.equal(step.version, 1, step.id);
    }

    const sse = await client.get<string>(`/api/trabajos/${id}/eventos`, { headers: alice, responseType: "text" });
    assert.equal(sse.status, 200);
    const log = frames(sse.data);
    assert.ok(log.length > 5);
    assert.equal(log.at(-1)?.event, "fin");
    assert.deepEqual(log.map((item) => item.id), Array.from({ length: log.length }, (_, index) => index + 1));
    const cursor = log[2].id;
    const replay = await client.get<string>(`/api/trabajos/${id}/eventos`, { headers: { ...alice, "Last-Event-ID": String(cursor) }, responseType: "text" });
    assert.deepEqual(frames(replay.data), log.slice(3));

    const voice = after.pasos.find((step) => step.id === "voz");
    assert.ok(voice);
    const section = z.object({ id: z.string(), bloques: z.array(z.string()), archivo: z.string(), marcas: z.array(z.object({ w: z.string(), s: z.number(), e: z.number() })) });
    const audio = z.object({ pista: z.string(), secciones: z.array(section), palabras: z.array(z.object({ w: z.string(), s: z.number(), e: z.number() })) }).parse(voice.salidas);
    assert.equal(audio.secciones.length, 2);
    assert.deepEqual(audio.palabras.map((word) => word.w), idea.split(/\s+/));
    assert.ok(audio.palabras.every((mark) => mark.e >= mark.s));
    const wav = await client.get<ArrayBuffer>(audio.pista, { headers: alice, responseType: "arraybuffer" });
    assert.equal(wav.status, 200);
    assert.equal((await client.get(audio.pista, { headers: bob })).status, 404);
    await inspectWav(Buffer.from(wav.data));
    const reviewOutputs = z.object({ pista: z.string(), meta: z.string() }).parse(after.pasos.find((step) => step.id === "revision_audio")?.salidas);
    const reviewedVoice = await client.get<ArrayBuffer>(reviewOutputs.pista, { headers: alice, responseType: "arraybuffer" });
    assert.equal(reviewedVoice.status, 200);
    assert.deepEqual(Buffer.from(reviewedVoice.data), Buffer.from(wav.data));
    assert.equal((await client.get(reviewOutputs.meta, { headers: alice })).status, 200);
    const unaffected = await client.get<ArrayBuffer>(audio.secciones[1].archivo, { headers: alice, responseType: "arraybuffer" });

    const partial = await client.post(`/api/proyectos/${pid}/voz/secciones/${audio.secciones[0].id}/regrabar`, { peticion: "Hazlo más breve." }, { headers: alice });
    assert.equal(partial.status, 202, JSON.stringify(partial.data));
    assert.equal((await done(jobId.parse(partial.data).trabajo_id)).estado_interno, "succeeded");
    const updated = shape.parse((await client.get(`/api/proyectos/${pid}`, { headers: alice })).data);
    const nextVoice = updated.pasos.find((step) => step.id === "voz");
    assert.equal(nextVoice?.version, 2);
    const changed = z.object({ secciones: z.array(section) }).parse(nextVoice?.salidas);
    assert.deepEqual(changed.secciones[1].marcas, audio.secciones[1].marcas);
    const retained = await client.get<ArrayBuffer>(changed.secciones[1].archivo, { headers: alice, responseType: "arraybuffer" });
    assert.deepEqual(Buffer.from(retained.data), Buffer.from(unaffected.data));
    const costs = z.object({ total: z.number(), eventos: z.array(z.object({ simulado: z.boolean() })) }).parse(
      (await client.get(`/api/proyectos/${pid}/coste/eventos`, { headers: alice })).data);
    assert.equal(costs.total, 3);
    assert.ok(costs.eventos.every((event) => event.simulado));
    const journal = z.object({ eventos: z.array(dataMap) }).parse((await client.get(`/api/proyectos/${pid}/bitacora`, { headers: alice })).data);
    assert.ok(journal.eventos.some((event) => event.evento === "paso_publicado"));

    const preview = await client.post(`/api/proyectos/${pid}/voz/previsualizar`, { segundos: 3, texto: "Una muestra de voz." }, { headers: alice });
    assert.equal(preview.status, 202);
    const heard = await done(jobId.parse(preview.data).trabajo_id);
    assert.equal(heard.estado_interno, "succeeded");
    const clip = z.object({ pista: z.string() }).parse(heard.resultado).pista;
    assert.equal((await client.get(clip, { headers: alice })).status, 200);

    const canceledProject = await create("cancelar");
    const canceled = await enqueue(canceledProject, { tanda: "guion" });
    await until(() => read(canceled), (job) => job.paso === "guion" && job.estado_interno === "running", "No se pudo cancelar");
    const stopRequest = await client.patch(`/api/trabajos/${canceled}`, { estado: "cancelado" }, { headers: alice });
    assert.equal(stopRequest.status, 200);
    assert.equal((await done(canceled)).estado_interno, "canceled");

    const ambiguousProject = await create("consumo incierto");
    const ambiguous = await enqueue(ambiguousProject, {});
    await until(async () => getPrisma().jobOperation.count({ where: { jobId: ambiguous, state: "inFlight" } }),
      (count) => count > 0, "No se reservó la síntesis");
    await stop(processor);
    processor = worker();
    const review = await done(ambiguous);
    assert.equal(review.estado_interno, "review", JSON.stringify(review));
    const duplicateCharge = await getPrisma().costEvent.count({ where: { operationKey: { startsWith: ambiguous } } });
    assert.equal(duplicateCharge, 0);
    assert.equal((await client.post(`/api/proyectos/${ambiguousProject}/generar`, {}, { headers: alice })).status, 409);
    const pending = await client.get(`/api/operaciones-revision?proyecto=${ambiguousProject}`, { headers: alice });
    assert.equal(pending.status, 200, JSON.stringify(pending.data));
    const operation = z.object({ operaciones: z.array(z.object({ operacion: z.string(), estado: z.string(), resultado_disponible: z.boolean() })) })
      .parse(pending.data).operaciones[0];
    assert.equal(operation.estado, "uncertain");
    assert.equal(operation.resultado_disponible, false);
    const operationPath = `/api/operaciones-revision/${ambiguous}/${encodeURIComponent(operation.operacion)}`;
    assert.equal((await client.get(operationPath, { headers: bob })).status, 403);
    const resolution = { resultado: "rechazo_confirmado", evidencia: "El proveedor confirmó el rechazo del fixture.", reintentar: true };
    const resolved = await client.patch(operationPath, resolution, { headers: alice });
    assert.equal(resolved.status, 200, JSON.stringify(resolved.data));
    const repeated = await client.patch(operationPath, resolution, { headers: alice });
    assert.equal(repeated.status, 200, JSON.stringify(repeated.data));
    assert.equal(repeated.data.repetida, true);
    const resumed = await until(() => read(ambiguous), (job) => job.estado_interno === "succeeded", "No se reanudó la operación resuelta");
    assert.equal(resumed.estado_interno, "succeeded");
    const reconciled = await getPrisma().costEvent.count({ where: { operationKey: `${ambiguous}:${operation.operacion}` } });
    assert.equal(reconciled, 1);
    const resolutions = await getPrisma().jobOperationResolution.count({ where: { jobId: ambiguous, operationKey: operation.operacion } });
    assert.equal(resolutions, 1);
  } finally {
    await stop(processor);
    await stop(api);
    await getPrisma().$disconnect();
  }
});
