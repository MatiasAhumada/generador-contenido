import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { test } from "node:test";
import { shortHttp as client, shortLogin as login, prepareSyntheticConnections } from "../fixtures/short-http";
import { z } from "zod";
import { detailSchema } from "@/components/studio/api";
import { createdShortSchema, shortListSchema } from "@/components/studio/shorts-api";
import { shortPlanSchema } from "@/schemas/short.schema";

test("shorts: autenticación, CSRF, aislamiento, presets y MP4 vertical de treinta segundos", { timeout: 120_000 }, async () => {
  assert.equal((await client.get("/api/shorts")).status, 401);
  const admin = await login("admin", "admin123");
  await prepareSyntheticConnections(admin);
  const bob = await login("Bob", "clave sintética Nº2!");
  const health = await client.get("/api/salud", { headers: admin });
  assert.ok(z.object({ simulado: z.literal(true) }).safeParse(health.data).success);
  assert.equal((await client.post("/api/shorts", {}, { headers: { Cookie: admin.Cookie } })).status, 403);
  for (const body of [
    { idea: "Un tema suficientemente largo", duracion: 40, estilo: "editorial" },
    { idea: "Un tema suficientemente largo", duracion: 30, estilo: "editorial", referencias: ["foto.jpg"] },
  ]) assert.equal((await client.post("/api/shorts", body, { headers: admin })).status, 400);
  for (const duration of [45, 60]) {
    const created = await client.post("/api/shorts", { idea: `Prueba del selector de ${duration} segundos ${Date.now()}`, duracion: duration, estilo: "comic" }, { headers: admin });
    assert.equal(created.status, 201, JSON.stringify(created.data));
    const id = createdShortSchema.parse(created.data).proyecto.id;
    const detail = detailSchema.parse((await client.get(`/api/proyectos/${id}`, { headers: admin })).data);
    const brief = detail.pasos.find((step) => step.id === "brief");
    const render = detail.pasos.find((step) => step.id === "render");
    const assets = detail.pasos.find((step) => step.id === "assets");
    assert.equal(brief?.params.duracion_objetivo_s, duration);
    assert.equal(render?.params.ancho, 1080);
    assert.equal(render?.params.alto, 1920);
    assert.deepEqual(assets?.params.referencias, []);
    assert.equal((await client.get(`/api/proyectos/${id}`, { headers: bob })).status, 404);
    const bobShorts = shortListSchema.parse((await client.get("/api/shorts", { headers: bob })).data).shorts;
    assert.ok(!bobShorts.some((short) => short.id === id));
  }
  const shorts = shortListSchema.parse((await client.get("/api/shorts", { headers: admin })).data).shorts;
  const finished = shorts.find((short) => short.duracion === 30 && short.video.vista);
  assert.ok(finished?.video.vista, "Primero generá un short de 30 s con admin en el navegador integrado.");
  const detail = detailSchema.parse((await client.get(`/api/proyectos/${finished.id}`, { headers: admin })).data);
  const plan = shortPlanSchema.parse(detail.pasos.find((step) => step.id === "guion")?.salidas.short_plan);
  assert.equal(plan.bloques.length, 6);
  assert.equal(plan.investigacion.simulada, true);
  assert.equal(plan.investigacion.fuentes.length, 0);
  const movie = await client.get(finished.video.vista, { headers: admin, responseType: "arraybuffer" });
  assert.equal(movie.status, 200);
  assert.equal((await client.get(finished.video.vista, { headers: bob })).status, 404);
  const directory = resolve(".local/shorts-verification");
  await mkdir(directory, { recursive: true });
  const path = resolve(directory, "short-30.mp4");
  await writeFile(path, Buffer.from(movie.data));
  const probe = spawnSync(process.env.STUDIO_FFPROBE_BINARY || "ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", path], { encoding: "utf8", windowsHide: true });
  assert.equal(probe.status, 0, probe.stderr);
  const metadata = z.object({ streams: z.array(z.object({ codec_type: z.string(), width: z.number().optional(), height: z.number().optional() })), format: z.object({ duration: z.coerce.number() }) }).parse(JSON.parse(probe.stdout));
  const video = metadata.streams.find((stream) => stream.codec_type === "video");
  assert.equal(video?.width, 1080);
  assert.equal(video?.height, 1920);
  assert.ok(Math.abs(metadata.format.duration - 30) < 0.05, `Duración obtenida: ${metadata.format.duration}`);
  assert.ok(metadata.streams.some((stream) => stream.codec_type === "audio"));
  await writeFile(resolve(directory, "ffprobe.json"), JSON.stringify(metadata, null, 2));
});
