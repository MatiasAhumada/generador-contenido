import { z } from "zod";
import { normalizedMediaPath, projectFileUrl } from "./project-view";

const scenes = z.object({ escenas: z.array(z.object({ imagen: z.string().optional() })) });

export function shortCover(publicId: string, outputs: unknown, files: { path: string }[]): string | null {
  const plan = scenes.safeParse(outputs);
  if (!plan.success) return null;
  for (const scene of plan.data.escenas) {
    if (!scene.imagen) continue;
    const image = normalizedMediaPath(scene.imagen);
    const matching = files.find((file) => image === file.path || image.endsWith(`/${file.path}`));
    if (matching && /\.(webp|png|jpg|jpeg|avif)$/i.test(matching.path) && !matching.path.split("/").some((part) => ["..", "."].includes(part))) return projectFileUrl(publicId, matching.path);
  }
  return null;
}
