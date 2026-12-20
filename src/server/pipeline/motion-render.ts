import { spawn } from "node:child_process";
import { once } from "node:events";
import { isAbsolute } from "node:path";
import sharp from "sharp";
import { motionLayers, motionSvg } from "@/lib/motion-scene";
import { cartoonSvg } from "@/lib/cartoon-scene";
import { cartoonAnimation, type CartoonAnimation } from "@/schemas/automatic-short.schema";
import type { MotionPlan, MotionScene } from "@/schemas/motion.schema";
import { StageFailure } from "@/server/errors/job-errors";
import { mediaEnvironment } from "./media-process";

function sceneSvg(scene: MotionScene | CartoonAnimation, environment: MotionPlan["entorno"], time: number, width = 540, height = 960, mode: "full" | "overlay" | "plate" = "full") {
  return cartoonAnimation.safeParse(scene).success ? cartoonSvg(scene as CartoonAnimation, time, width, height) : motionSvg(scene as MotionScene, environment, time, width, height, mode);
}
export async function verifySceneMotion(scene: MotionScene | CartoonAnimation, environment: MotionPlan["entorno"]) {
  const cartoon = cartoonAnimation.safeParse(scene).success;
  const world = (time: number) => cartoon ? cartoonSvg(scene as CartoonAnimation, time, 540, 960, false) : sceneSvg(scene, environment, time);
  const a = await sharp(Buffer.from(world(0.2))).raw().toBuffer();
  const b = await sharp(Buffer.from(world(3.9))).raw().toBuffer();
  // An entering actor may cross the frame edge. Compare the actual background
  // layer for cartoons instead of treating every edge pixel as scenery.
  const backgroundA = cartoon ? await sharp(Buffer.from(cartoonSvg(scene as CartoonAnimation, 0.2, 540, 960, false, true))).raw().toBuffer() : null;
  const backgroundB = cartoon ? await sharp(Buffer.from(cartoonSvg(scene as CartoonAnimation, 3.9, 540, 960, false, true))).raw().toBuffer() : null;
  let changed = 0; let fixedBackground = cartoon ? backgroundA!.equals(backgroundB!) : true;
  for (let y = 0; y < 960; y++) for (let x = 0; x < 540; x++) {
    const offset = (y * 540 + x) * 4;
    const differs = a.subarray(offset, offset + 3).some((value, channel) => Math.abs(value - b[offset + channel]) > 10);
    if (differs) changed++;
    if (!cartoon && x < 20 && y > 300 && y < 550 && differs) fixedBackground = false;
  }
  if (!fixedBackground || changed < 300) throw new StageFailure("MOTION_NOT_DETECTED", "La escena no tiene una acción visible con el fondo fijo. Revisá su plan de movimiento.");
  if (cartoonAnimation.safeParse(scene).success && (scene as CartoonAnimation).elenco.length && changed < 1500) throw new StageFailure("MOTION_NOT_DETECTED", `La actuación de ${scene.id} no cambió lo suficiente.`);
  return { escena: scene.id, accion: scene.accion, changedPixels: changed, fixedBackground,
    camera: cartoon ? (scene as CartoonAnimation).direccion?.camara.movimiento ?? "fija" : "fixed",
    capas: cartoon ? ["personajes", "gestos", "miradas", "objeto"] : motionLayers(scene as MotionScene) };
}

export async function renderMotionClip(scene: MotionScene | CartoonAnimation, environment: MotionPlan["entorno"], input: {
  directory: string; name: string; width: number; height: number; fps: number; frames: number; plateOnly?: boolean; backgroundVideo?: string; backgroundImage?: string; signal: AbortSignal;
}) {
  const qa = await verifySceneMotion(scene, environment);
  const binary = process.env.STUDIO_FFMPEG_BINARY || "ffmpeg";
  if (binary !== "ffmpeg" && !isAbsolute(binary)) throw new StageFailure("FFMPEG_CONFIG", "La ruta de FFmpeg debe ser absoluta.");
  input.signal.throwIfAborted();
  const child = spawn(binary, ["-hide_banner", "-loglevel", "error", "-y", "-f", "image2pipe", "-vcodec", "png", "-framerate", String(input.fps), "-i", "pipe:0",
    ...(input.backgroundVideo || input.backgroundImage ? [...(input.backgroundImage ? ["-loop", "1"] : []), "-i", input.backgroundVideo ?? input.backgroundImage!, "-filter_complex", `[1:v]${input.backgroundVideo ? `setpts=${input.frames / input.fps / 5}*PTS,tpad=stop_mode=clone:stop_duration=${input.frames / input.fps},` : ""}scale=${input.width}:${input.height},fps=${input.fps},setsar=1[base];[base][0:v]overlay=shortest=1[v]`, "-map", "[v]"] : []),
    "-frames:v", String(input.frames), "-r", String(input.fps), "-c:v", "libx264", "-threads", "2", "-preset", "veryfast", "-crf", "21", "-pix_fmt", "yuv420p", "-an", input.name],
  { cwd: input.directory, env: mediaEnvironment(), windowsHide: true, stdio: ["pipe", "ignore", "ignore"], signal: input.signal });
  let failure: Error | undefined;
  const closed = new Promise<void>((resolve, reject) => {
    child.on("error", (error) => { failure = error; reject(new StageFailure("MOTION_RENDER_FAILED", "No se pudo iniciar el render de capas.")); });
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new StageFailure("MOTION_RENDER_FAILED", "No se pudo codificar la escena animada."));
    });
  });
  void closed.catch(() => {});
  child.stdin.on("error", (error) => { failure = error; });
  try {
    for (let frame = 0; frame < input.frames; frame++) {
      input.signal.throwIfAborted();
      if (failure) throw new StageFailure("MOTION_RENDER_FAILED", "Se interrumpió la codificación de la escena.");
      const seconds = cartoonAnimation.safeParse(scene).success ? frame / input.frames * 5 : frame / input.fps;
      const png = await sharp(Buffer.from(sceneSvg(scene, environment, seconds, input.width, input.height, input.backgroundVideo || input.backgroundImage ? "overlay" : input.plateOnly ? "plate" : "full"))).png().toBuffer();
      if (!child.stdin.write(png)) await Promise.race([once(child.stdin, "drain"), closed]);
    }
    child.stdin.end();
    await closed;
    return qa;
  } finally {
    child.stdin.destroy();
    if (child.exitCode == null) child.kill();
  }
}
