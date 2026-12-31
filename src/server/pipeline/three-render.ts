import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import puppeteer from "puppeteer-core";
import sharp from "sharp";
import { CARTOON_PROBE } from "@/lib/cartoon-probe-script";
import { THREE_SCENE_SCRIPT } from "@/lib/three-scene-script";
import type { CartoonAnimation } from "@/schemas/automatic-short.schema";
import { StageFailure } from "@/server/errors/job-errors";
import { mediaEnvironment } from "./media-process";

let threeModule: Promise<string> | undefined;
function moduleSource() {
  threeModule ??= (async () => {
    const root = join(process.cwd(), "node_modules", "three", "build");
    const [module, core] = await Promise.all([readFile(join(root, "three.module.js"), "utf8"), readFile(join(root, "three.core.js"), "base64")]);
    return Buffer.from(module.replaceAll("'./three.core.js'", `'data:text/javascript;base64,${core}'`)).toString("base64");
  })();
  return threeModule;
}

export function launchThreeBrowser(size = { width: 540, height: 960 }) {
  const executablePath = process.env.STUDIO_CHROMIUM_BINARY || undefined;
  return puppeteer.launch({ executablePath, channel: executablePath ? undefined : "chrome", headless: true,
      pipe: true,
      env: mediaEnvironment(), defaultViewport: size,
      args: ["--enable-webgl", "--enable-unsafe-swiftshader", "--disable-background-networking", "--disable-sync", "--no-first-run"] });
}

async function session(scene: CartoonAnimation | null, size = { width: 540, height: 960 }) {
  let browser;
  try {
    browser = await launchThreeBrowser(size);
    const page = await browser.newPage();
    if (process.env.STUDIO_THREE_DEBUG === "1") {
      page.on("pageerror", error => { if (error instanceof Error) console.error("three-pageerror", error.name, error.message.slice(0, 250)); });
      page.on("console", message => { if (message.type() === "error") console.error("three-console", message.text().slice(0, 250)); });
    }
    await page.setOfflineMode(true);
    const source = await moduleSource();
    const direction = JSON.stringify(scene).replace(/</g, "\\u003c");
    await page.setContent(`<html><head><style>html,body{margin:0;width:${size.width}px;height:${size.height}px;overflow:hidden}canvas{display:block}</style></head><body><script>window.DIRECTION=${direction};window.RENDER_SIZE=${JSON.stringify(size)}</script><script type="module">import * as THREE_MODULE from "data:text/javascript;base64,${source}";window.THREE=THREE_MODULE;${scene === null ? CARTOON_PROBE : THREE_SCENE_SCRIPT}</script></body></html>`, { waitUntil: "load" });
    await page.waitForFunction("window.THREE_READY === true", { timeout: 15_000 });
    return { browser, page };
  } catch (error) {
    await browser?.close();
    throw new StageFailure("THREE_RENDER_UNAVAILABLE", "No se pudo iniciar la escena 3D local. Revisá Chromium y WebGL.", { cause: error });
  }
}

export function cartoonProbeSession() { return session(null); }

export async function threeFrame(scene: CartoonAnimation, time: number): Promise<Buffer> {
  const { browser, page } = await session(scene);
  try {
    await page.evaluate((t) => (window as typeof window & { renderFrame: (time: number) => void }).renderFrame(t), time);
    return Buffer.from(await page.screenshot({ type: "png" }));
  } finally { await browser.close(); }
}

function motionCount(a: Buffer, b: Buffer) {
  let changed = 0;
  for (let i = 0; i < a.length; i += 4) {
    if (Math.abs(a[i] - b[i]) > 12 || Math.abs(a[i + 1] - b[i + 1]) > 12 || Math.abs(a[i + 2] - b[i + 2]) > 12) changed++;
  }
  return changed;
}

export async function renderThreeClip(scene: CartoonAnimation, input: {
  directory: string; name: string; fps: number; frames: number; width: number; height: number; signal: AbortSignal;
}) {
  input.signal.throwIfAborted();
  const { browser, page } = await session(scene);
  const image = async (time: number, fixedCamera = false) => {
    await page.evaluate(([t, lock]) => (window as typeof window & { renderFrame: (time: number, lock: boolean) => void }).renderFrame(t, lock), [time, fixedCamera] as [number, boolean]);
    return Buffer.from(await page.screenshot({ type: "png" }));
  };
  try {
    const first = await image(.2, true);
    const last = await image(3.9, true);
    const [a, b] = await Promise.all([sharp(first).raw().toBuffer(), sharp(last).raw().toBuffer()]);
    const changed = motionCount(a, b);
    if (changed < 1500) throw new StageFailure("MOTION_NOT_DETECTED", `La escena 3D ${scene.id} no muestra actuación suficiente con cámara fija.`);
    const child = spawn(process.env.STUDIO_FFMPEG_BINARY || "ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "image2pipe", "-vcodec", "png", "-framerate", String(input.fps), "-i", "pipe:0",
      "-frames:v", String(input.frames), "-vf", `scale=${input.width}:${input.height}:flags=lanczos`,
      "-c:v", "libx264", "-threads", "2", "-preset", "veryfast", "-crf", "21", "-pix_fmt", "yuv420p", "-an", input.name],
    { cwd: input.directory, env: mediaEnvironment(), windowsHide: true, stdio: ["pipe", "ignore", "ignore"], signal: input.signal });
    const closed = new Promise<void>((resolve, reject) => {
      child.on("error", () => reject(new StageFailure("THREE_RENDER_UNAVAILABLE", "No se pudo iniciar FFmpeg para la escena 3D.")));
      child.on("close", (code) => code === 0 ? resolve() : reject(new StageFailure("THREE_RENDER_UNAVAILABLE", "FFmpeg no pudo codificar la escena 3D.")));
    });
    void closed.catch(() => {});
    try {
      for (let frame = 0; frame < input.frames; frame++) {
        input.signal.throwIfAborted();
        const png = await image(frame / input.frames * 5);
        if (!child.stdin.write(png)) await Promise.race([once(child.stdin, "drain"), closed]);
      }
      child.stdin.end();
      await closed;
      return { escena: scene.id, changedPixels: changed, fixedBackground: true, camera: scene.direccion?.camara.movimiento ?? "fija", capas: ["personajes_3d", "gestos", "objetos_3d"] };
    } finally { child.stdin.destroy(); if (child.exitCode == null) child.kill(); }
  } finally { await browser.close(); }
}
