import { z } from "zod";
import { hybridDirection } from "@/schemas/hybrid.schema";
import { assignedCharacters } from "@/schemas/cast.schema";
import { asJsonObject } from "@/server/domain/json";
import { StageFailure } from "@/server/errors/job-errors";
import { hybridOperation } from "@/server/repository/hybrid.repository";
import { castBlocker } from "@/server/services/cast.service";
import { castOf, castFingerprint, assertCurrentCastDirection, assertCastSnapshot } from "./cast";
import { castFrameKey } from "./cast-frame";
import { projectArtifact, stepOutputs, type StageContext } from "./context";
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const evidence = z.object({ version: z.literal(1), operacion: z.string().startsWith("reference-frame:"), fotograma_checksum: hash, imagen_checksum: hash, personajes: z.array(z.string()) }).strict();
const scenes = z.array(z.object({ id: z.string(), imagen: z.string(), checksum: hash, clip: z.string().min(1), referencia_huella: hash, elenco_fotograma: evidence }));
const failure = () => new StageFailure("CAST_FRAME_REQUIRED", "Hay elenco, pero faltan escenas condicionadas y verificadas para este guion. Reanudá desde Imágenes. Se conserva el video anterior y la voz corregida.");
export function castAssetProof(context: Pick<StageContext, "project">, outputs: unknown) {
  const cast = castOf(context); if (!cast.length) return null;
  const data = asJsonObject(outputs); const direction = hybridDirection.safeParse(data.direccion_hibrida);
  if (!direction.success) throw failure();
  assertCurrentCastDirection(context, direction.data);
  const parsed = scenes.safeParse(data.escenas); if (!parsed.success || parsed.data.length !== direction.data.escenas.length) throw failure();
  for (const [index, scene] of parsed.data.entries()) {
    const shot = direction.data.escenas[index]; const ids = direction.data.reparto!.find(row => row.escena === shot.id)!.personajes;
    const proof = scene.elenco_fotograma;
    if (scene.id !== shot.id || scene.referencia_huella !== castFingerprint(assignedCharacters(cast, ids)) || scene.checksum !== proof.imagen_checksum || JSON.stringify(proof.personajes) !== JSON.stringify(ids)) throw failure();
  }
  return { direction: direction.data, scenes: parsed.data };
}
export async function assertCastAssetEvidence(context: StageContext) {
  await assertCastSnapshot(context);
  if (!castOf(context).length) return;
  try {
    const proof = castAssetProof(context, stepOutputs(context.project, "assets"))!;
    for (const [index, scene] of proof.scenes.entries()) {
      const key = castFrameKey(context, proof.direction, proof.direction.escenas[index]);
      const operation = await hybridOperation(context.project.id, key);
      const receipt = z.object({ checksum: hash, personajes: z.array(z.string()) }).safeParse(operation?.receipt);
      if (key !== scene.elenco_fotograma.operacion || operation?.state !== "completed" || !receipt.success || receipt.data.checksum !== scene.elenco_fotograma.fotograma_checksum || JSON.stringify(receipt.data.personajes) !== JSON.stringify(scene.elenco_fotograma.personajes)) throw failure();
      if ((await projectArtifact(context, scene.imagen)).checksum !== scene.checksum) throw failure();
      await projectArtifact(context, scene.clip);
    }
  } catch (error) {
    const message = error instanceof StageFailure && ["CAST_DIRECTION_REQUIRED", "CAST_ASSIGNMENT_INVALID", "CAST_FRAME_REQUIRED"].includes(error.code) ? error.message : failure().message;
    await castBlocker(context.claim.studioId, context.project.publicId, message);
    throw new StageFailure("CAST_FRAME_REQUIRED", message);
  }
}

export function assertCastComposition(context: Pick<StageContext, "project">, composed: unknown) {
  const proof = castAssetProof(context, stepOutputs(context.project, "assets")); if (!proof) return;
  const actual = z.array(z.object({ id: z.string(), imagen: z.string(), clip: z.string(), referencia_huella: hash, checksum: hash })).safeParse(composed);
  if (!actual.success || actual.data.length !== proof.scenes.length || actual.data.some((scene, index) => { const source = proof.scenes[index]; return scene.id !== source.id || scene.imagen !== source.imagen || scene.clip !== source.clip || scene.referencia_huella !== source.referencia_huella || scene.checksum !== source.checksum; })) throw failure();
}
