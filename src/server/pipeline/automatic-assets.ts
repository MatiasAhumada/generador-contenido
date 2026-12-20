import { makeEditorialAssets } from "./editorial-assets";
import sharp from "sharp";
import { cartoonDirection, cartoonAnimation } from "@/schemas/automatic-short.schema";
import { cartoonSvg } from "@/lib/cartoon-scene";
import { threeFrame } from "./three-render";
import { asJsonObject } from "@/server/domain/json";
import { StageFailure } from "@/server/errors/job-errors";
import { draftArtifact, jsonDraft } from "./artifacts";
import { planScenes, visualHash } from "./visual-plan";
import { stepOutputs, type StageContext } from "./context";

export async function makeAutomaticAssets(context: StageContext) {
  if (asJsonObject(context.project.config).editorial_fotograma_v1 === true) return makeEditorialAssets(context);
  const direction = cartoonDirection.parse(stepOutputs(context.project, "guion").direccion_automatica);
  const scenes = await planScenes(context.project, [], context.payload.providerMode);
  if (scenes.length !== direction.escenas.length) throw new StageFailure("CARTOON_SCENES_INVALID", "El audio y la dirección no coinciden; reintentá Imágenes tras revisar Guion y Voz.");
  const files = [];
  const animated = [];
  for (const [index, scene] of scenes.entries()) {
    const planned = direction.escenas[index];
    if (planned.id !== scene.id) throw new StageFailure("CARTOON_SCENES_INVALID", `El plano ${scene.id} no coincide con la dirección.`);
    const animation = cartoonAnimation.parse({ ...planned, personajes: direction.personajes.filter(person => planned.elenco.some(actor => actor.personaje === person.id)),
      ...(asJsonObject(context.project.config).motor_3d === true && { motor: "three" }),
      ...(asJsonObject(context.project.config).comic_editorial === true && { arte: "editorial" }) });
    const frame = animation.motor === "three" ? await threeFrame(animation, 1.8) : Buffer.from(cartoonSvg(animation, 1.8));
    const bytes = await sharp(frame).webp({ quality: 84 }).toBuffer();
    const image = await draftArtifact(`${scene.id}.webp`, bytes);
    files.push(image);
    animated.push({ ...scene, imagen: image.name, checksum: image.checksum, animacion: animation, huella: visualHash({ animation, text: scene.texto, audio: [scene.t_in, scene.t_out] }), tipo_visual: animation.motor === "three" ? "personajes_3d" : "caricatura_2d_animada" });
    await context.update((index + 1) / scenes.length * .9, `Preparando actuación ${scene.id}`);
  }
  const outputs = asJsonObject({ escenas: animated, direccion_automatica: direction, plan: "plan.json", resumen: `${animated.length} planos de caricatura 2D` });
  files.push(await jsonDraft("plan.json", outputs));
  return { outputs, files, size: scenes.length, units: animated.map(scene => ({ key: scene.id, outputs: asJsonObject(scene) })) };
}
