import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { z } from "zod";
import { detailSchema, jobSchema } from "@/components/studio/api";
import { shortListSchema } from "@/components/studio/shorts-api";

const origin = "http://127.0.0.1:3000";
let cookie = ""; let csrf = "";
const requests: { path: string; method: string; status: number }[] = [];
async function request(path: string, method = "GET", body?: object) {
  const response = await fetch(origin + path, { method, headers: { Cookie: cookie, Origin: origin, "Content-Type": "application/json", "x-csrf-token": csrf, "Idempotency-Key": randomUUID() }, body: body ? JSON.stringify(body) : undefined, redirect: "error" });
  const setCookie = response.headers.get("set-cookie"); if (setCookie) cookie = setCookie.split(";", 1)[0];
  requests.push({ path, method, status: response.status });
  return response;
}
async function token() { const response = await request("/api/csrf"); csrf = z.object({ csrfToken: z.string() }).parse(await response.json()).csrfToken; }
await token(); assert.equal((await request("/api/login", "POST", { username: "hybrid-browser", password: "hybrid-fixture-123" })).status, 200); await token();
const health = await request("/api/shorts/setup");
assert.equal(z.object({ simulado: z.literal(true) }).safeParse(await health.json()).success, true, "Este ensayo solo puede usar el servidor fixture aislado.");
assert.equal((await request("/api/shorts/setup", "POST", { accion: "completar_simulacion" })).status, 200);
const before = shortListSchema.parse(await (await request("/api/shorts")).json()); assert.equal(before.shorts.length, 0);
const created = await request("/api/shorts", "POST", { idea: "Una notificación pregunta si queda una caja. El comerciante mira el stock, registra la última venta y responde con alivio.", duracion: 30, estilo: "editorial", movimiento: "hibrido", modelo: "gpt-6-luna", esfuerzo: "medium" });
assert.equal(created.status, 201); const pid = z.object({ proyecto: z.object({ id: z.string() }) }).parse(await created.json()).proyecto.id;
const generated = await request(`/api/proyectos/${pid}/generar`, "POST", { tanda: "video", modo: "pendientes" }); assert.equal(generated.status, 202);
const id = z.object({ trabajo_id: z.string() }).parse(await generated.json()).trabajo_id;
let job = jobSchema.parse(await (await request(`/api/trabajos/${id}`)).json());
for (let poll = 0; ["queued", "running"].includes(job.estado_interno) && poll < 120; poll++) {
  await wait(1000); job = jobSchema.parse(await (await request(`/api/trabajos/${id}`)).json());
}
assert.equal(job.estado_interno, "succeeded", job.mensaje);
const list = shortListSchema.parse(await (await request("/api/shorts")).json()); assert.equal(list.shorts.length, 1); assert.equal(list.shorts[0].id, pid); assert.ok(list.shorts[0].portada);
const detail = detailSchema.parse(await (await request(`/api/proyectos/${pid}`)).json()); assert.ok(detail.video.vista);
const movie = await request(detail.video.vista); assert.equal(movie.status, 200);
const directory = resolve("exports/hybrid-mvp"); await mkdir(directory, { recursive: true });
const path = join(directory, "Hibrido-http-automatico-1080x1920.mp4"); await writeFile(path, Buffer.from(await movie.arrayBuffer()));
const metadata = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", path], { encoding: "utf8", windowsHide: true }));
assert.equal(Number(metadata.format.duration), 30); assert.equal(metadata.streams[0].width, 1080); assert.equal(metadata.streams[0].height, 1920);
execFileSync("ffmpeg", ["-v", "error", "-i", path, "-f", "null", "NUL"], { windowsHide: true });
const costs = await (await request(`/api/proyectos/${pid}/hibrido`)).json();
await writeFile(join(directory, "http-qa.json"), JSON.stringify({ project: pid, state: job.estado_interno, cards: 1, manualGenerationGates: 0, generationCommands: 1, dimensions: [1080, 1920], seconds: 30, costs, simulated: true, realProviderRequests: 0, requests }, null, 2));
console.log({ project: pid, state: job.estado_interno, cards: 1, generationCommands: 1, seconds: 30, dimensions: [1080, 1920], simulated: true });
