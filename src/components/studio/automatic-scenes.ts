import { z } from "zod";
import { sceneFramesSchema } from "@/schemas/scene-frames.schema";
import { idPath, mutateApi, readApi } from "./api";

export async function finishScenes(project: string, rates: string[], progress: (message: string) => void) {
  const endpoint = `/api/proyectos/${idPath(project)}/editorial`;
  const scenes = endpoint + "/escenas";
  const initial = await readApi(scenes, sceneFramesSchema);
  for (const [index, scene] of initial.scenes.entries()) {
    if (scene.frame?.estado === "aprobado") continue;
    const position = `${index + 1} de ${initial.scenes.length}`;
    progress(`Preparando imagen ${position}`);
    if (scene.frame) return `Revisá la imagen ${position} antes de continuar.`;
    const quoted = await mutateApi("POST", scenes, sceneFramesSchema, { scene: scene.id, action: "cotizar" });
    const quote = quoted.scenes.find(row => row.id === scene.id)?.quote;
    if (!quote || Number(quote.amount) !== Number(rates[Math.min(index, 1)])) {
      return `Cambió el precio de la imagen ${position}. Consultá el nuevo costo en el detalle.`;
    }
    const generated = await mutateApi("POST", scenes, sceneFramesSchema, { scene: scene.id, action: "generar", token: quote.token });
    const frame = generated.scenes.find(row => row.id === scene.id)?.frame;
    if (!frame?.url || frame.layout !== "single" || frame.captions) return `Revisá la imagen ${position} antes de continuar.`;
    await mutateApi("POST", scenes, sceneFramesSchema, { scene: scene.id, action: "aprobar", token: frame.id });
  }
  progress("Preparando el montaje…");
  await mutateApi("POST", endpoint, z.object({ trabajo_id: z.string() }), { accion: "animar" });
  return "";
}
