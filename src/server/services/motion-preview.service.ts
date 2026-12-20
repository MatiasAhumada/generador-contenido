import { createHash } from "node:crypto";
import { copyFile, mkdir, open, readdir, stat, unlink } from "node:fs/promises";
import { join, resolve } from "node:path";
import { asJsonObject } from "@/server/domain/json";
import { ApiError } from "@/server/errors/api-error";
import { notFound } from "@/server/http/route";
import { findProject } from "@/server/repository/project.repository";
import { dropRenderDirectory, makeRenderDirectory } from "@/server/storage/exports";
import { streamFile } from "@/server/storage/media";
import { renderMotionClip } from "@/server/pipeline/motion-render";
import { cartoonAnimation } from "@/schemas/automatic-short.schema";
import { ffmpeg } from "@/server/pipeline/media-process";
import { resolvedMotionPlan } from "@/server/pipeline/motion-plan";
import { storedScenes } from "@/server/pipeline/visual-plan";
import { projectFileUrl } from "@/server/domain/project-view";

const pending = new Map<string, Promise<void>>();
const hour = 3_600_000;

async function preview(studio: string, pid: string, sceneId: string) {
  const project = await findProject(studio, pid) ?? notFound();
  if (sceneId === "inicio") {
    if (asJsonObject(project.config).editorial_fotograma_v1 === true) throw new ApiError(409, "EDITORIAL_FRAME_REQUIRED", "Usá el fotograma editorial y aprobalo; este modo no usa la vista previa procedural.");
    if (asJsonObject(project.config).historias_animadas !== true) throw new ApiError(400, "STORY_PREVIEW_UNAVAILABLE", "La vista previa de historias animadas corresponde a los shorts nuevos en 2D.");
    const outputs = asJsonObject(project.steps.find((step) => step.key === "assets")?.outputs ?? {});
    const saved = Array.isArray(outputs.escenas) ? outputs.escenas : [];
    const scenes = saved.slice(0, 2).map((entry) => cartoonAnimation.safeParse(asJsonObject(entry).animacion));
    if (scenes.length !== 2 || scenes.some((result) => !result.success || result.data.motor === "three")) {
      throw new ApiError(409, "STORY_PREVIEW_ASSETS", "Primero terminá Imágenes para ver los dos primeros planos animados.");
    }
    const animations = scenes.map((result) => result.data!);
    const scope = createHash("sha256").update(`${studio}:${project.id}`).digest("hex");
    const key = createHash("sha256").update(JSON.stringify({ engine: 3, animations })).digest("hex");
    const root = resolve(process.env.STUDIO_MOTION_PREVIEW_ROOT || ".local/motion-previews", scope);
    return { scenes: animations, environment: "local", root, key, path: join(root, `${key}.mp4`) };
  }
  const params = asJsonObject(project.steps.find((step) => step.key === "assets")?.params ?? {});
  if (params.referencia_huella) throw new ApiError(400, "REFERENCE_PREVIEW", "La prueba genérica 2D no representa la foto. Generá las escenas con referencia y revisá el clip existente desde el editor.");
  const parsed = resolvedMotionPlan(project);
  if (!parsed.success || !["capas", "hibrido"].includes(String(params.modo_visual))) throw new ApiError(400, "MOTION_PLAN_REQUIRED", "Guardá primero un plan de escenas animadas.");
  const scene = parsed.data.escenas.find((entry) => entry.id === sceneId) ?? notFound();
  const scope = createHash("sha256").update(`${studio}:${project.id}`).digest("hex");
  const key = createHash("sha256").update(JSON.stringify({ engine: 2, scene, environment: parsed.data.entorno })).digest("hex");
  const root = resolve(process.env.STUDIO_MOTION_PREVIEW_ROOT || ".local/motion-previews", scope);
  return { scene, environment: parsed.data.entorno, root, key, path: join(root, `${key}.mp4`) };
}

export async function prepareMotionPreview(request: Request, studio: string, pid: string, sceneId: string) {
  const project = await findProject(studio, pid) ?? notFound();
  if (sceneId === "inicio") {
    const entry = await preview(studio, pid, sceneId);
    if (!("scenes" in entry) || !entry.scenes) notFound();
    const fresh = await stat(entry.path).then((file) => Date.now() - file.mtimeMs < hour).catch(() => false);
    if (!fresh) {
      let work = pending.get(entry.path);
      if (!work) {
        work = (async () => {
          await mkdir(entry.root, { recursive: true, mode: 0o700 });
          const directory = await makeRenderDirectory();
          const signal = AbortSignal.timeout(240_000);
          try {
            for (const [index, scene] of entry.scenes.entries()) {
              await renderMotionClip(scene, "local", { directory, name: `plano-${index}.mp4`, width: 360, height: 640, fps: 12, frames: 60, signal });
            }
            await ffmpeg(["-i", "plano-0.mp4", "-i", "plano-1.mp4", "-filter_complex", "[0:v][1:v]concat=n=2:v=1:a=0[v]", "-map", "[v]", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-an", "inicio.mp4"], directory, signal);
            await copyFile(join(directory, "inicio.mp4"), entry.path);
          } finally { await dropRenderDirectory(directory); }
        })().finally(() => pending.delete(entry.path));
        pending.set(entry.path, work);
      }
      await work;
    }
    return { url: `/api/proyectos/${encodeURIComponent(pid)}/animacion/prueba?escena=inicio&firma=${entry.key}`, duracion: 10, proveedores: false };
  }
  const params = asJsonObject(project.steps.find((step) => step.key === "assets")?.params ?? {});
  if (params.referencia_huella) {
    const scene = storedScenes(project).data?.find((entry) => entry.id === sceneId);
    if (!scene?.clip || scene.referencia_huella !== params.referencia_huella || !project.files.some((file) => file.path === scene.clip)) throw new ApiError(400, "REFERENCE_PREVIEW", "Todavía no hay un clip vigente con esta referencia. Generá Imágenes primero; no se muestra el personaje genérico.");
    return { url: projectFileUrl(pid, scene.clip), duracion: 5, proveedores: false };
  }
  const entry = await preview(studio, pid, sceneId);
  if (!("scene" in entry) || !entry.scene) notFound();
  const fresh = await stat(entry.path).then((file) => Date.now() - file.mtimeMs < hour).catch(() => false);
  if (!fresh) {
    let work = pending.get(entry.path);
    if (!work) {
      work = (async () => {
        await mkdir(entry.root, { recursive: true, mode: 0o700 });
        for (const file of await readdir(entry.root)) {
          if (!/^[a-f0-9]{64}\.mp4$/.test(file)) continue;
          const path = join(entry.root, file);
          if (Date.now() - (await stat(path)).mtimeMs >= hour) await unlink(path);
        }
        const directory = await makeRenderDirectory();
        try {
          await renderMotionClip(entry.scene, entry.environment, { directory, name: "demo.mp4", width: 540, height: 960, fps: 24, frames: 120, signal: AbortSignal.any([request.signal, AbortSignal.timeout(120_000)]) });
          await copyFile(join(directory, "demo.mp4"), entry.path);
        } finally { await dropRenderDirectory(directory); }
      })().finally(() => pending.delete(entry.path));
      pending.set(entry.path, work);
    }
    await work;
  }
  return { url: `/api/proyectos/${encodeURIComponent(pid)}/animacion/prueba?escena=${sceneId}&firma=${entry.key}`, duracion: 5, proveedores: false };
}

export async function motionPreviewResponse(request: Request, studio: string, pid: string, sceneId: string) {
  const entry = await preview(studio, pid, sceneId);
  if (sceneId !== "inicio" && (!("scene" in entry) || !entry.scene)) notFound();
  if (new URL(request.url).searchParams.get("firma") !== entry.key) notFound();
  const file = await open(entry.path, "r").catch(() => null);
  if (!file) notFound();
  const metadata = await file.stat();
  if (Date.now() - metadata.mtimeMs >= hour) { await file.close(); throw new ApiError(410, "MOTION_PREVIEW_EXPIRED", "Volvé a probar esta escena para actualizar su vista previa."); }
  return streamFile(request, file, "video/mp4", { etag: `"${entry.key}"`, modified: metadata.mtime });
}
