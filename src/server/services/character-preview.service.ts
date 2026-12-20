import { createHash } from "node:crypto";
import { copyFile, mkdir, open, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { characterDirection } from "@/schemas/character-preview.schema";
import { ApiError } from "@/server/errors/api-error";
import { notFound } from "@/server/http/route";
import { findProject } from "@/server/repository/project.repository";
import { renderCharacterPreview } from "@/server/pipeline/character-preview";
import { dropRenderDirectory, makeRenderDirectory } from "@/server/storage/exports";
import { streamFile } from "@/server/storage/media";
import { getReference } from "./visual-reference.service";

const digest = /^[a-f0-9]{64}$/; const hour = 3_600_000;
const pending = new Map<string, Promise<void>>();
function scope(studio: string, id: string) {
  const hash = createHash("sha256").update(`${studio}:${id}`).digest("hex");
  return resolve(process.env.STUDIO_MOTION_PREVIEW_ROOT || ".local/motion-previews", hash);
}
export async function prepareCharacterPreview(request: Request, studio: string, pid: string, input: unknown) {
  const direction = characterDirection.parse(input); const project = await findProject(studio, pid) ?? notFound();
  const reference = await getReference(studio, pid);
  if (reference?.estado !== "lista" || !reference.ficha) throw new ApiError(400, "REFERENCE_ANALYSIS_REQUIRED", "Analizá primero la referencia desde Material. La prueba no usa un personaje genérico como sustituto de tu foto.");
  if (!/person|silueta|humano|comerciante|vendedor|mujer|hombre|chic|robot|figura/i.test(reference.ficha.principal + " " + reference.ficha.rasgos)) throw new ApiError(400, "CHARACTER_REFERENCE_UNSUPPORTED", "Este ensayo usa una silueta humanoide. La ficha describe otro tipo de sujeto; no se sustituyó por una persona genérica.");
  const key = createHash("sha256").update(JSON.stringify({ engine: 1, reference: reference.checksum, card: reference.ficha, direction })).digest("hex");
  const root = scope(studio, project.id); const path = join(root, `character-${key}.mp4`);
  if (!await stat(path).then((file) => Date.now() - file.mtimeMs < hour).catch(() => false)) {
    let work = pending.get(path);
    if (!work) {
      work = (async () => {
        await mkdir(root, { recursive: true, mode: 0o700 }); const directory = await makeRenderDirectory();
        try { await copyFile(await renderCharacterPreview(reference.ficha!, direction, directory, AbortSignal.any([request.signal, AbortSignal.timeout(120_000)])), path); }
        finally { await dropRenderDirectory(directory); }
      })().finally(() => pending.delete(path)); pending.set(path, work);
    }
    await work;
  }
  if ((await getReference(studio, pid))?.checksum !== reference.checksum) throw new ApiError(409, "REFERENCE_CHANGED", "La foto cambió durante la prueba. Volvé a preparar la vista previa.");
  return { url: `/api/proyectos/${encodeURIComponent(pid)}/animacion/personaje?firma=${key}`, duracion: 5, proveedores: false, referencia: reference.checksum };
}
export async function characterPreviewResponse(request: Request, studio: string, pid: string) {
  const project = await findProject(studio, pid) ?? notFound(); const key = new URL(request.url).searchParams.get("firma") ?? "";
  if (!digest.test(key)) notFound();
  const file = await open(join(scope(studio, project.id), `character-${key}.mp4`), "r").catch(() => null); if (!file) notFound();
  const info = await file.stat(); if (Date.now() - info.mtimeMs > hour) { await file.close(); throw new ApiError(410, "PREVIEW_EXPIRED", "La prueba venció. Podés crearla otra vez sin proveedores."); }
  return streamFile(request, file, "video/mp4", { etag: `"${key}"`, modified: info.mtime });
}
