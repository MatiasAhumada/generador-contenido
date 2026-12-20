import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import sharp from "sharp";
import { getPrisma } from "@/lib/prisma";
import { scopedKey, putImage, readImage, readImageByChecksum } from "@/server/storage/r2";
import { attachVisualFiles } from "@/server/repository/visual.repository";
import { projectMedia } from "@/server/services/media.service";

export async function verifyR2Fixture(studio: string, pid: string, projectId: string) {
  const before = { ...process.env };
  const objects = new Map<string, Buffer>(); let puts = 0; let conflicts = 0;
  const server = createServer(async (request, response) => {
    const key = decodeURIComponent(new URL(request.url ?? "", "http://127.0.0.1").pathname).replace(/^\/fixture-images\//, "");
    if (request.method === "PUT") {
      assert.equal(request.headers["if-none-match"], "*");
      const chunks = []; for await (const chunk of request) chunks.push(Buffer.from(chunk));
      if (objects.has(key)) { conflicts++; response.writeHead(412, { "Content-Type": "application/xml" }).end("<Error><Code>PreconditionFailed</Code></Error>"); return; }
      puts++; objects.set(key, Buffer.concat(chunks)); response.writeHead(200, { ETag: '"fixture"' }).end(); return;
    }
    const bytes = objects.get(key);
    if (!bytes) { response.writeHead(404, { "Content-Type": "application/xml" }).end("<Error><Code>NoSuchKey</Code></Error>"); return; }
    response.writeHead(200, { "Content-Type": "image/webp", "Content-Length": bytes.length }).end(bytes);
  });
  server.listen(0, "127.0.0.1"); await once(server, "listening");
  const address = server.address(); assert.ok(address && typeof address !== "string");
  Object.assign(process.env, { R2_ENDPOINT: `http://127.0.0.1:${address.port}`, R2_ACCESS_KEY_ID: "fixture-only", R2_SECRET_ACCESS_KEY: "fixture-only", R2_BUCKET_NAME: "fixture-images", R2_PUBLIC_URL: "" });
  try {
    const bytes = await sharp({ create: { width: 16, height: 16, channels: 3, background: "#541bce" } }).webp().toBuffer();
    const checksum = createHash("sha256").update(bytes).digest("hex");
    const signal = new AbortController().signal;
    const identity = { id: projectId, name: "Quedán cinco versión 2" };
    const first = await putImage(studio, checksum, bytes, signal, identity); assert.ok(first);
    assert.match(first.key, /\/quedan-cinco-version-2-[a-f0-9]{12}\/images\//);
    assert.deepEqual(await readImageByChecksum(studio, checksum, signal, identity), bytes, "Recuperación de una operación no publicada.");
    assert.deepEqual(await putImage(studio, checksum, bytes, signal, identity), first); assert.equal(conflicts, 1);
    const database = getPrisma();
    await database.mediaArtifact.create({ data: { studioId: studio, checksum, bytes: BigInt(bytes.length), remoteKey: first.key, remoteBucket: first.bucket } });
    assert.deepEqual(await putImage(studio, checksum, bytes, signal, { id: "different-project", name: "Otro" }), first); assert.equal(puts, 1, "Deduplicación sin subir ni mover el objeto existente.");
    assert.deepEqual(await readImageByChecksum(studio, checksum, signal), bytes);
    await attachVisualFiles(studio, pid, "fixture", [{ name: "poster.webp", checksum, bytes: BigInt(bytes.length) }]);
    assert.equal((await database.mediaArtifact.findUniqueOrThrow({ where: { studioId_checksum: { studioId: studio, checksum } } })).remoteKey, first.key, "Vincular una copia local no borra la clave remota.");
    const media = await projectMedia(new Request("http://127.0.0.1:3000/a/fixture"), studio, pid, "fixture/poster.webp"); assert.equal(media.status, 200); assert.deepEqual(Buffer.from(await media.arrayBuffer()), bytes);
    await assert.rejects(projectMedia(new Request("http://127.0.0.1:3000/a/fixture"), "foreign-studio", pid, "fixture/poster.webp"));
    await assert.rejects(readImage("foreign-studio", checksum, first.key, first.bucket, signal));
    const legacyBytes = await sharp({ create: { width: 16, height: 16, channels: 3, background: "#e0bd58" } }).webp().toBuffer();
    const legacyChecksum = createHash("sha256").update(legacyBytes).digest("hex"); const legacy = scopedKey(studio, legacyChecksum);
    objects.set(legacy, legacyBytes);
    await database.mediaArtifact.create({ data: { studioId: studio, checksum: legacyChecksum, bytes: BigInt(legacyBytes.length), remoteKey: legacy, remoteBucket: first.bucket } });
    assert.deepEqual(await readImageByChecksum(studio, legacyChecksum, signal), legacyBytes);
    assert.equal((await putImage(studio, legacyChecksum, legacyBytes, signal, identity))?.key, legacy);
    assert.equal(puts, 1, "El histórico no se vuelve a publicar ni cambia de clave.");
    return { puts, conflicts, legacyReadable: true, crossStudioDenied: true };
  } finally {
    server.closeAllConnections(); await new Promise<void>((resolve) => server.close(() => resolve()));
    for (const key of ["R2_ENDPOINT", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET_NAME", "R2_PUBLIC_URL"]) {
      if (before[key]) process.env[key] = before[key]; else delete process.env[key];
    }
  }
}
