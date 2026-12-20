import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import type { VisualCard } from "@/schemas/visual-reference.schema";
import type { CharacterDirection } from "@/schemas/character-preview.schema";
import { characterSvg } from "@/lib/character-scene";
import { ffmpeg } from "./media-process";

export async function renderCharacterPreview(card: VisualCard, direction: CharacterDirection, directory: string, signal: AbortSignal) {
  for (let frame = 0; frame < 120; frame++) {
    signal.throwIfAborted();
    const image = await sharp(Buffer.from(characterSvg(card, direction, frame / 24))).png().toBuffer();
    await writeFile(join(directory, `${String(frame).padStart(4, "0")}.png`), image);
  }
  await ffmpeg(["-framerate", "24", "-i", "%04d.png", "-frames:v", "120", "-r", "24", "-c:v", "libx264", "-threads", "2", "-pix_fmt", "yuv420p", "-an", "character.mp4"], directory, signal);
  return join(directory, "character.mp4");
}
