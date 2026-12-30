import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { alignWords } from "@/server/domain/narration";
import { cartoonProbeSession } from "./three-render";
import { ffmpeg } from "./media-process";

const words = alignWords(["¡Hola!", "¡Mirá!", "¡Chau!"], [
  { w: "hola", s: 0, e: 1 }, { w: "mirá", s: 1, e: 2 }, { w: "chau", s: 2, e: 3 },
], 0);

export function probePose(time: number) {
  const word = words.find(mark => time >= mark.s && time < mark.e);
  if (!word) throw new RangeError("Tiempo fuera de la prueba");
  const phase = (time - word.s) / (word.e - word.s);
  return { time, shot: word.indice, caption: word.visible,
    lift: word.indice === 1 ? Math.sin(Math.PI * phase) : 0 };
}

type Pose = ReturnType<typeof probePose>;

export async function renderCartoonProbe(directory: string, fps: number, signal: AbortSignal,
  onFrame?: (frame: number) => void) {
  if (!Number.isInteger(fps) || fps < 12 || fps > 60) throw new RangeError("FPS inválidos");
  signal.throwIfAborted();
  const cwd = await mkdtemp(join(directory, "cartoon-"));
  try {
    const { browser, page } = await cartoonProbeSession();
    try {
      for (let frame = 0; frame < 3 * fps; frame++) {
        signal.throwIfAborted();
        const png = await page.evaluate((pose) =>
          (window as Window & { capturePose?: (value: Pose) => string }).capturePose?.(pose),
        probePose(frame / fps));
        if (!png) throw new Error("Falta el cuadro cartoon");
        await writeFile(join(cwd, frame + ".png"), Buffer.from(png, "base64"), { signal });
        onFrame?.(frame);
      }
    } finally { await browser.close(); }
    await ffmpeg(["-framerate", String(fps), "-i", "%d.png", "-an", "-c:v", "libx264",
      "-threads", "2", "-pix_fmt", "yuv420p", "probe.mp4"], cwd, signal);
    return await readFile(join(cwd, "probe.mp4"), { signal });
  } finally { await rm(cwd, { recursive: true, force: true }); }
}
