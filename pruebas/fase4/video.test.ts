import assert from "node:assert/strict";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { access, mkdir, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { isAbsolute, join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { test } from "node:test";
import axios from "axios";
import sharp from "sharp";
import { z } from "zod";
import { getPrisma } from "../../src/lib/prisma";

const origin = new URL(process.env.PHASE4_TEST_ORIGIN ?? "http://127.0.0.1:3124");
const database = new URL(z.string().min(1).parse(process.env.DATABASE_URL));
assert.equal(origin.hostname, "127.0.0.1");
assert.equal(database.hostname, "127.0.0.1");
assert.equal(decodeURIComponent(database.pathname.slice(1)), process.env.STUDIO_IMPORT_DATABASE);
const exportRoot = z.string().refine(isAbsolute).parse(process.env.STUDIO_EXPORT_ROOT);
const api = axios.create({ baseURL: origin.origin, proxy: false, validateStatus: () => true, timeout: 15_000 });
const record = z.record(z.string(), z.unknown());
const job = z.object({ estado_interno: z.string(), error: z.string().nullable(), resultado: record.nullable() });
const scene = z.object({ id: z.string(), imagen: z.string().optional(), checksum: z.string().optional(), t_in: z.number(), t_out: z.number(),
  subtitulos: z.array(z.object({ desde: z.number(), hasta: z.number(), texto: z.string() })).optional() });
const project = z.object({ proyecto: z.object({ id: z.string() }), video: z.object({ estado: z.string() }),
  pasos: z.array(z.object({ id: z.string(), estado: z.string(), salidas: record })) });
const result = z.object({ exportacion: z.string(), vista: z.string(), descarga: z.string(), vence: z.iso.datetime(), subtitulos: z.string() });

function start(args: string[], env: NodeJS.ProcessEnv) {
  const child = spawn(process.execPath, args, { env, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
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

async function eventually<T>(get: () => Promise<T>, accepts: (value: T) => boolean, label: string, max = 40_000) {
  const deadline = Date.now() + max;
  let value;
  while (Date.now() < deadline) {
    value = await get();
    if (accepts(value)) return value;
    await wait(120);
  }
  throw new Error(`${label} ${JSON.stringify(value)}`);
}

async function login(username: string, password: string) {
  const initial = await api.get("/api/csrf");
  const session = initial.headers["set-cookie"]?.[0].split(";")[0];
  const token = z.object({ csrfToken: z.string() });
  const login = await api.post("/api/login", { username, password }, { headers: { Cookie: session, "X-CSRF-Token": token.parse(initial.data).csrfToken } });
  assert.equal(login.status, 200);
  const cookie = login.headers["set-cookie"]?.[0].split(";")[0];
  const active = await api.get("/api/csrf", { headers: { Cookie: cookie } });
  return { Cookie: cookie, "X-CSRF-Token": token.parse(active.data).csrfToken };
}

test("de la narración a un MP4 temporal, con almacenamiento, edición y reutilización", { timeout: 160_000 }, async () => {
  const uploaded = new Map<string, Buffer>();
  let reads = 0;
  let failUploads = true;
  let failReads = false;
  const r2 = createServer(async (req, res) => {
    assert.ok(req.headers.authorization?.startsWith("AWS4-HMAC-SHA256"));
    const key = new URL(req.url ?? "", "http://127.0.0.1").pathname;
    if (req.method === "PUT") {
      const parts = [];
      for await (const chunk of req) parts.push(Buffer.from(chunk));
      if (failUploads) {
        res.writeHead(503, { "Content-Type": "application/xml" }).end("<Error><Code>ServiceUnavailable</Code></Error>");
        return;
      }
      uploaded.set(key, Buffer.concat(parts));
      res.writeHead(200, { ETag: '"fixture"' }).end();
      return;
    }
    const bytes = uploaded.get(key);
    if (failReads) res.writeHead(503, { "Content-Type": "application/xml" }).end("<Error><Code>ServiceUnavailable</Code></Error>");
    else if (bytes) {
      reads++;
      res.writeHead(200, { "Content-Type": "image/webp", "Content-Length": bytes.length }).end(bytes);
    } else res.writeHead(404, { "Content-Type": "application/xml" }).end("<Error><Code>NoSuchKey</Code></Error>");
  });
  r2.listen(0, "127.0.0.1");
  await once(r2, "listening");
  const address = z.object({ port: z.number() }).parse(r2.address());
  const env = { ...process.env, STUDIO_PROVIDER_MODE: "fixture", STUDIO_ORIGIN: origin.origin, STUDIO_POLL_MS: "140",
    STUDIO_FIXTURE_DELAY_MS: "0", NEXT_TELEMETRY_DISABLED: "1", R2_ENDPOINT: `http://127.0.0.1:${address.port}`,
    R2_ACCOUNT_ID: "", R2_ACCESS_KEY_ID: "fake-r2", R2_SECRET_ACCESS_KEY: "fake-secret", R2_BUCKET_NAME: "fixture-images", R2_PUBLIC_URL: "" };
  let server: ChildProcess | undefined;
  let worker: ChildProcess | undefined;
  try {
    server = start(["node_modules/next/dist/bin/next", "start", "--hostname", origin.hostname, "--port", origin.port], env);
    worker = start(["--import", "tsx", "src/server/worker/main.ts"], env);
    await eventually(async () => (await api.get("/api/health").catch(() => ({ status: 0 }))).status, (code) => code === 200, "Next no arrancó");
    const alice = await login("Alice", "clave sintética Nº1!");
    const bob = await login("Bob", "clave sintética Nº2!");
    const created = await api.post("/api/proyectos", { nombre: `Fase 4 ${Date.now()}`,
      material: "El taller del barrio abre temprano.\n\nLos vecinos comparten herramientas y aprenden juntos.", duracion_objetivo_s: 12 }, { headers: alice });
    assert.equal(created.status, 201);
    const pid = z.object({ proyecto: z.object({ id: z.string() }) }).parse(created.data).proyecto.id;
    const base = `/api/proyectos/${pid}`;
    const put = async (resource: string, body: object) => {
      const response = await api.put(`${base}/${resource}`, body, { headers: alice });
      assert.equal(response.status, 200, JSON.stringify(response.data));
      return response.data;
    };
    const run = async (resource: string, body: object, state = "succeeded") => {
      const response = await api.post(`${base}/${resource}`, body, { headers: alice });
      assert.equal(response.status, 202, JSON.stringify(response.data));
      const { trabajo_id: id } = z.object({ trabajo_id: z.uuid() }).parse(response.data);
      const finished = await eventually(async () => job.parse((await api.get(`/api/trabajos/${id}`, { headers: alice })).data),
        (item) => !["queued", "running"].includes(item.estado_interno), "El trabajo visual no terminó");
      assert.equal(finished.estado_interno, state, JSON.stringify(finished));
      return { id, ...finished };
    };
    await run("generar", {});
    await put("pasos/render/params", { params: { ancho: 360, alto: 640, fps: 24, cierre: true } });
    await put("callouts/plan", { transicion: "fundido", rotulos: { S001: "El taller" } });
    const failed = await run("pasos/assets/ejecutar", {}, "failed");
    assert.equal(failed.error, "R2_UPLOAD_FAILED");
    assert.equal((await api.get(`${base}/previsualizacion`, { headers: alice })).status, 409);
    failUploads = false;
    await run("pasos/assets/ejecutar", {});
    const preview = async () => {
      const response = await api.get(`${base}/previsualizacion`, { headers: alice });
      assert.equal(response.status, 200, JSON.stringify(response.data));
      return z.object({ escenas: z.array(scene), audio: z.string(), duracion: z.number(), resolucion: z.array(z.number()) }).parse(response.data);
    };
    const before = await preview();
    assert.deepEqual(before.escenas.map((shot) => shot.id), ["S001", "S002"]);
    assert.equal(before.escenas[0].t_in, 0);
    assert.equal(before.escenas[0].t_out, before.escenas[1].t_in);
    assert.equal(before.escenas[1].t_out, before.duracion);
    assert.deepEqual(before.resolucion, [360, 640]);
    assert.ok(before.escenas.every((shot) => shot.subtitulos?.length));
    const protectedImage = before.escenas[0].imagen;
    assert.ok(protectedImage);
    assert.equal((await api.get(protectedImage, { headers: bob })).status, 404);
    const image = await api.get(protectedImage, { headers: alice, responseType: "arraybuffer" });
    assert.equal(image.status, 200, Buffer.from(image.data).toString("utf8", 0, 250));
    assert.ok(reads > 0);
    failReads = true;
    assert.equal((await api.get(protectedImage, { headers: alice })).status, 503);
    failReads = false;

    await put("direccion", { plan: { S001: "Una mesa de madera junto a la ventana." } });
    const assetState = z.object({ unidades_obsoletas: z.array(z.string()) }).parse((await api.get(`${base}/pasos/assets`, { headers: alice })).data);
    assert.deepEqual(assetState.unidades_obsoletas, ["S001"]);
    await run("pasos/assets/ejecutar", { unidades: ["S001"] });
    const after = await preview();
    assert.notEqual(after.escenas[0].checksum, before.escenas[0].checksum);
    assert.equal(after.escenas[1].checksum, before.escenas[1].checksum);
    assert.equal(after.escenas[1].imagen, before.escenas[1].imagen);
    const count = await getPrisma().costEvent.count({ where: { projectKey: pid, step: "assets", simulated: true } });
    assert.equal(count, 3);

    const form = new FormData();
    const reference = await sharp({ create: { width: 80, height: 70, channels: 4, background: { r: 80, g: 90, b: 120, alpha: 0.5 } } }).png().toBuffer();
    form.append("imagen", new Blob([new Uint8Array(reference)], { type: "image/png" }), "referencia.png");
    const attachment = await api.post(`${base}/repaso/imagenes`, form, { headers: alice });
    assert.equal(attachment.status, 201, JSON.stringify(attachment.data));
    const url = z.object({ archivos: z.array(z.object({ url: z.string() })) }).parse(attachment.data).archivos[0].url;
    const note = await api.post(`${base}/repaso`, { t: 0.2, texto: "Verificar el taller.", imagenes: [url] }, { headers: alice });
    assert.equal(note.status, 201, JSON.stringify(note.data));
    const annotation = await api.post(`${base}/capturas`, { paso: "callouts", t_video: 0.2, comentario: "Mantener despejada la parte superior.",
      imagen_b64: reference.toString("base64"), trazos: [{ x: 0.3, y: 0.5 }] }, { headers: alice });
    assert.equal(annotation.status, 201, JSON.stringify(annotation.data));
    const saved = z.object({ captura: z.object({ id: z.uuid(), escena: z.string(), imagen: z.string() }) }).parse(annotation.data).captura;
    assert.equal(saved.escena, "S001");
    assert.equal((await api.get(saved.imagen, { headers: bob })).status, 404);
    await run("capturas/aplicar", { capturas: [saved.id], modo: "solo_assets" });
    const captured = await api.get(`${base}/capturas`, { headers: alice });
    assert.ok(z.object({ capturas: z.array(z.object({ aplicada: z.boolean() })) }).parse(captured.data).capturas[0].aplicada);
    const sound = await api.get(before.audio, { headers: alice, responseType: "arraybuffer" });
    assert.equal(sound.status, 200);
    const soundtrack = new FormData();
    soundtrack.append("audio", new Blob([new Uint8Array(sound.data)], { type: "audio/wav" }), "cama.wav");
    const soundUpload = await api.post(`${base}/sonido/archivos`, soundtrack, { headers: alice });
    assert.equal(soundUpload.status, 201, JSON.stringify(soundUpload.data));
    const soundFile = z.object({ archivos: z.array(z.object({ url: z.string() })) }).parse(soundUpload.data).archivos[0].url;
    await put("sonido", { musica: soundFile, volumen: 0.05, efectos: [{ archivo: soundFile, t: 0.1, volumen: 0.04 }] });
    await put("cartelas", { plan: { S002: { titulo: "Aprender juntos", subtitulo: "El taller" } } });
    const mounted = result.parse((await run("generar", { tanda: "montaje" })).resultado);
    const view = await api.get(mounted.vista, { headers: alice, responseType: "arraybuffer" });
    assert.equal(view.status, 200, Buffer.from(view.data).toString("utf8", 0, 400));
    assert.equal(view.headers["cache-control"], "private, no-store");
    const download = await api.head(mounted.descarga, { headers: alice });
    assert.equal(download.headers["content-disposition"], `attachment; filename="${pid}.mp4"`);
    assert.equal((await api.get(mounted.vista, { headers: bob })).status, 404);
    const partial = await api.get(mounted.vista, { headers: { ...alice, Range: "bytes=0-31", "If-Range": view.headers.etag }, responseType: "arraybuffer" });
    assert.equal(partial.status, 206);
    assert.deepEqual(Buffer.from(partial.data), Buffer.from(view.data).subarray(0, 32));
    assert.equal((await api.get(mounted.vista, { headers: { ...alice, Range: "bytes=999999999-" } })).status, 416);
    assert.equal((await api.get(mounted.vista, { headers: { ...alice, Range: "bytes=0-1", "If-Range": '"old"' }, responseType: "arraybuffer" })).status, 200);
    assert.equal((await api.get(`${base}/cartelas/vista?plano=S002`, { headers: alice })).status, 200);
    const subtitles = await api.get(mounted.subtitulos, { headers: alice, responseType: "text" });
    assert.match(subtitles.data, /Dialogue: .*El taller del barrio abre/u);
    const finalProject = project.parse((await api.get(base, { headers: alice })).data);
    assert.equal(finalProject.video.estado, "disponible");
    assert.ok(finalProject.pasos.slice(5).every((step) => step.estado === "listo"));

    await mkdir(exportRoot, { recursive: true });
    const file = join(exportRoot, "verified-phase4-video.mp4");
    await writeFile(file, Buffer.from(view.data));
    const probe = spawnSync(process.env.PHASE4_TEST_FFPROBE ?? "ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", file], { encoding: "utf8", windowsHide: true });
    assert.equal(probe.status, 0, probe.stderr);
    const info = z.object({ streams: z.array(z.object({ codec_name: z.string(), width: z.number().optional(), height: z.number().optional() })),
      format: z.object({ duration: z.coerce.number() }) }).parse(JSON.parse(probe.stdout));
    assert.deepEqual(info.streams.map((stream) => stream.codec_name), ["h264", "aac"]);
    assert.equal(info.streams[0].width, 360);
    assert.equal(info.streams[0].height, 640);
    assert.ok(Math.abs(info.format.duration - (before.duracion + 1.5)) < 0.15);
    const frame = spawnSync(process.env.STUDIO_FFMPEG_BINARY || "ffmpeg", ["-v", "error", "-ss", String(info.format.duration - 0.4), "-i", file,
      "-frames:v", "1", "-vf", "crop=2:2:0:0,format=rgb24", "-f", "rawvideo", "pipe:1"], { windowsHide: true });
    assert.equal(frame.status, 0, frame.stderr.toString());
    assert.ok([25, 19, 42].every((expected, index) => Math.abs(expected - frame.stdout[index]) <= 8));

    const second = await run("generar", { tanda: "montaje" });
    const remounted = result.parse(second.resultado);
    assert.equal(second.resultado?.clips_reutilizados, 2);
    assert.equal((await api.get(mounted.vista, { headers: alice })).status, 404);
    const exp = await getPrisma().export.findUniqueOrThrow({ where: { id: remounted.exportacion } });
    assert.ok(Math.abs(exp.expiresAt.getTime() - exp.createdAt.getTime() - 3_600_000) < 1000);
    await getPrisma().$executeRaw`UPDATE "Export" SET "expiresAt" = clock_timestamp() - interval '1 second' WHERE "id" = ${remounted.exportacion}`;
    assert.equal((await api.get(remounted.vista, { headers: alice })).status, 410);
    assert.equal((await api.get(remounted.vista, { headers: bob })).status, 404);
    await stop(worker);
    worker = start(["--import", "tsx", "src/server/worker/main.ts"], env);
    await eventually(() => access(join(exportRoot, `${remounted.exportacion}.mp4`)).then(() => false, () => true), Boolean, "El MP4 caducado sigue en disco");
    assert.equal(project.parse((await api.get(base, { headers: alice })).data).video.estado, "vencido");

    await stop(worker);
    worker = start(["--import", "tsx", "src/server/worker/main.ts"], { ...env, R2_ENDPOINT: "", R2_ACCESS_KEY_ID: "", R2_SECRET_ACCESS_KEY: "", R2_BUCKET_NAME: "" });
    const local = await api.post("/api/proyectos", { nombre: `Fase 4 local ${Date.now()}`,
      material: `La prueba local abre una carpeta en el estudio ${Date.now()}.` }, { headers: alice });
    assert.equal(local.status, 201);
    const localId = z.object({ proyecto: z.object({ id: z.string() }) }).parse(local.data).proyecto.id;
    const localJob = await api.post(`/api/proyectos/${localId}/generar`, { tanda: "imagenes" }, { headers: alice });
    assert.equal(localJob.status, 202);
    const localJobId = z.object({ trabajo_id: z.uuid() }).parse(localJob.data).trabajo_id;
    const localResult = await eventually(async () => job.parse((await api.get(`/api/trabajos/${localJobId}`, { headers: alice })).data),
      (item) => !["queued", "running"].includes(item.estado_interno), "El trabajo con almacenamiento local no terminó");
    assert.equal(localResult.estado_interno, "succeeded", JSON.stringify(localResult));
    const localPreview = await api.get(`/api/proyectos/${localId}/previsualizacion`, { headers: alice });
    const localImage = z.object({ escenas: z.array(scene).nonempty() }).parse(localPreview.data).escenas[0].imagen;
    assert.ok(localImage);
    const remoteBefore = reads;
    assert.equal((await api.get(localImage, { headers: alice, responseType: "arraybuffer" })).status, 200);
    assert.equal(reads, remoteBefore);
  } finally {
    await stop(worker);
    await stop(server);
    r2.closeAllConnections();
    await new Promise<void>((resolve) => r2.close(() => resolve()));
    await getPrisma().$disconnect();
  }
});
