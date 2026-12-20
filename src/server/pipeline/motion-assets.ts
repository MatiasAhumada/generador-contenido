import sharp from "sharp";
import { writeFile, readFile } from "node:fs/promises";
import { join } from "node:path";
import { motionSvg } from "@/lib/motion-scene";
import { motionPlan } from "@/schemas/motion.schema";
import { fallbackMotionPlan } from "@/schemas/hybrid.schema";
import type { ArtifactDraft } from "@/server/domain/job";
import { asJsonObject } from "@/server/domain/json";
import { imageOptions } from "@/server/domain/visual";
import { StageFailure } from "@/server/errors/job-errors";
import { putImage } from "@/server/storage/r2";
import { castBlocker } from "@/server/services/cast.service";
import { updateReferenceState } from "@/server/services/visual-reference.service";
import { dropRenderDirectory, makeRenderDirectory } from "@/server/storage/exports";
import { castAssetProof } from "./cast-evidence";
import { assertCurrentCastDirection, assertCastSnapshot, castOf } from "./cast";
import { draftImageArtifact, draftArtifact, jsonDraft } from "./artifacts";
import { stepParams, type StageContext } from "./context";
import { planScenes, projectFormat, visualHash } from "./visual-plan";
import { resolvedMotionPlan } from "./motion-plan";
import { hybridClip } from "./hybrid-clip";
import { resolveHybridDirection } from "./hybrid-direction";
import { referenceOf } from "./visual-reference";
import { makeReferenceFrame } from "./reference-frame";
import { makeOriginalFrame } from "./original-frame";
import { ffmpeg } from "./media-process";
import { preparedPath, visualCheckpoint, checkpointFingerprint } from "./visual-checkpoint";
import { storyStyleOf } from "./story-style";

async function plate(bytes: Buffer, id: string, context: StageContext) {
  const directory = await makeRenderDirectory();
  try { await writeFile(join(directory, "plate.png"), bytes); await ffmpeg(["-loop", "1", "-i", "plate.png", "-t", "5", "-r", "30", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-an", "plate.mp4"], directory, context.signal); return draftArtifact(`${id}-plate.mp4`, await readFile(join(directory, "plate.mp4"))); }
  finally { await dropRenderDirectory(directory); }
}
function scenesCount(context: StageContext) { return Number(asJsonObject(context.project.config).shorts && asJsonObject(asJsonObject(context.project.config).shorts).duration) / 5; }
export interface MotionAssetDependencies { frame?: typeof makeReferenceFrame; original?: typeof makeOriginalFrame; clip?: typeof hybridClip; plate?: typeof plate; }
export async function makeMotionAssets(context: StageContext, dependencies: MotionAssetDependencies = {}) {
  await assertCastSnapshot(context);
  const params = stepParams(context.project, "assets"); const hybrid = params.modo_visual === "hibrido";
  const dynamic = storyStyleOf(context.project.config) === "historia_dinamica";
  const direction = (hybrid || (dynamic && scenesCount(context) === 6)) ? await resolveHybridDirection(context) : undefined;
  const manual = motionPlan.safeParse(stepParams(context.project, "callouts").plan_movimiento).data;
  const plan = manual ?? (direction ? fallbackMotionPlan(direction) : resolvedMotionPlan(context.project).data);
  if (!plan) throw new StageFailure("MOTION_PLAN_REQUIRED", "Falta un plan de acciones válido para las escenas.");
  if (projectFormat(context.project) !== "vertical") throw new StageFailure("MOTION_FORMAT", "Las escenas animadas requieren 9:16.");
  const scenes = await planScenes(context.project, [], context.payload.providerMode);
  if (scenes.length !== plan.escenas.length || scenes.some(scene => !plan.escenas.some(action => action.id === scene.id))) throw new StageFailure("MOTION_PLAN_REQUIRED", "El plan no coincide con las escenas actuales.");
  const reference = referenceOf(context); const cast = castOf(context); const conditioned = Boolean(reference || cast.length);
  if (conditioned && !hybrid) throw new StageFailure("REFERENCE_NOT_HONORED", "Las referencias activas requieren Híbrido automático. No se sustituyeron por actores genéricos.");
  if (cast.length) { if (!direction) throw new StageFailure("CAST_DIRECTION_REQUIRED", "Falta la dirección del elenco."); assertCurrentCastDirection(context, direction); }
  const graphicsOnly = params.clips_politica === "graficos";
  const chosen = graphicsOnly || !hybrid ? [] : direction?.escenas.filter(scene => scene.clip).toSorted((a, b) => b.prioridad - a.prioridad).slice(0, 2).map(scene => scene.id) ?? [];
  const options = imageOptions(params);
  const fingerprint = checkpointFingerprint({ direction: direction ?? null, plan, model: options.modelo_openrouter, resolution: options.resolution, mode: context.payload.providerMode });
  const metadata = asJsonObject({ estado: "fotogramas", bloqueo: null, direccion: direction ?? null, preset_narrativo: storyStyleOf(context.project.config) });
  await visualCheckpoint(context, fingerprint, metadata);
  const files: ArtifactDraft[] = [];
  // Prepare and durably link EVERY still before checking video capabilities or sending a clip.
  const prepared = [];
  for (const scene of scenes) {
    const action = plan.escenas.find(row => row.id === scene.id)!; const shot = direction?.escenas.find(row => row.id === scene.id);
    const frame = direction && shot ? conditioned ? await (dependencies.frame ?? makeReferenceFrame)(context, direction, shot) : dynamic && hybrid ? await (dependencies.original ?? makeOriginalFrame)(context, direction, shot) : undefined : undefined;
    if (cast.length && (!frame || !("operation" in frame))) throw new StageFailure("REFERENCE_NOT_HONORED", "Falta el fotograma condicionado del elenco. No se usó un actor genérico.");
    const bytes = frame ? await sharp(frame.bytes).webp({ quality: 85 }).toBuffer() : await sharp(Buffer.from(motionSvg(action, plan.entorno, 2.8))).webp({ quality: 85 }).toBuffer();
    const draft = await draftImageArtifact(`${scene.id}.webp`, bytes); const remote = await putImage(context.claim.studioId, draft.checksum, bytes, context.signal, { id: context.project.id, name: context.project.publicId });
    const image = { ...draft, remoteKey: remote?.key, remoteBucket: remote?.bucket };
    const png = frame && "frameChecksum" in frame && typeof frame.frameChecksum === "string" ? { name: `${scene.id}-frame.png`, checksum: frame.frameChecksum, bytes: BigInt(frame.bytes.length) } : null;
    const row = asJsonObject({ id: scene.id, imagen: preparedPath(image), checksum: image.checksum, estado_clip: chosen.includes(scene.id) ? "pendiente" : "graficos", personajes: direction?.reparto?.find(row => row.escena === scene.id)?.personajes ?? [] });
    const linked = await visualCheckpoint(context, fingerprint, metadata, row, [image, ...(png ? [png] : [])]); files.push(linked[0]);
    prepared.push({ scene, action, shot, frame, image: linked[0], row });
    await context.update(.1 + .35 * prepared.length / scenes.length, `Fotograma ${scene.id} guardado · ${prepared.length}/${scenes.length}`);
  }
  const animated = []; const decisions = [];
  for (const item of prepared) {
    const { scene, action, shot, frame, image } = item; delete scene.movimiento; delete scene.cartela;
    let clipPath: string | undefined; let mode = frame ? "fotograma_graficos" : "capas_2D";
    let reason = graphicsOnly ? "Alternativa elegida explícitamente: gráficos sobre el fotograma; sin actuación orgánica del personaje." : "La dirección eligió gráficos animados para esta escena; el fotograma no es un clip de actuación.";
    let actual: string | null = null;
    if (hybrid && direction && shot && chosen.includes(scene.id)) {
      const result = await (dependencies.clip ?? hybridClip)(context, direction, { ...shot, ...action }, false, undefined, true, frame?.bytes);
      if (result.file) { const linked = await visualCheckpoint(context, fingerprint, { estado: "clips", bloqueo: null }, { ...item.row, clip: preparedPath(result.file), estado_clip: "clip_verificado" }, [result.file]); files.push(linked[0]); clipPath = linked[0].projectPath; mode = context.payload.providerMode === "fixture" ? "clip_simulado" : "clip_real"; reason = result.reason; actual = result.realCost ?? null; }
      else if (frame) {
        reason = result.reason.replace(/Se usó 2D/g, "No se generó el clip").replace(/se usó 2D/g, "no se generó el clip");
        await visualCheckpoint(context, fingerprint, { estado: "clips_pendientes", bloqueo: reason }, { ...item.row, estado_clip: "bloqueado", motivo: reason });
        if (cast.length) await castBlocker(context.claim.studioId, context.project.publicId, reason);
        if (reference) await updateReferenceState(context.claim.studioId, context.project.publicId, { ...reference, motivo: reason });
        throw new StageFailure(result.blocked === "capability" ? "CLIP_CAPABILITY_BLOCKED" : "CLIP_PENDING", reason);
      } else reason = result.reason;
    }
    if (frame && !clipPath) { const file = await (dependencies.plate ?? plate)(frame.bytes, scene.id, context); const linked = await visualCheckpoint(context, fingerprint, { estado: "clips", bloqueo: null }, { ...item.row, clip: preparedPath(file), estado_clip: "graficos" }, [file]); files.push(linked[0]); clipPath = linked[0].projectPath; }
    decisions.push({ escena: scene.id, modo: mode, motivo: reason, costo_real_usd: actual });
    const proof = cast.length && frame && "operation" in frame && "frameChecksum" in frame ? { version: 1, operacion: frame.operation, fotograma_checksum: frame.frameChecksum, imagen_checksum: image.checksum, personajes: direction!.reparto!.find(row => row.escena === scene.id)!.personajes } : null;
    animated.push({ ...scene, imagen: image.projectPath!, checksum: image.checksum, ...(clipPath && { clip: clipPath }), ...(conditioned && frame && { referencia_huella: frame.reference }), ...(proof && { elenco_fotograma: proof }), tipo_visual: mode,
      huella: visualHash({ engine: 4, action, environment: plan.entorno, clip: clipPath ?? null, frame: image.checksum }), animacion: { ...action, entorno: plan.entorno } });
  }
  const outputs = asJsonObject({ escenas: animated, plan: "plan.json", plan_movimiento: plan, modo_visual: "capas", decisiones: decisions, ...(direction && { direccion_hibrida: direction }), resumen: `${scenes.length} escenas preparadas · clips y gráficos identificados` });
  castAssetProof(context, outputs); await visualCheckpoint(context, fingerprint, { estado: "listo", bloqueo: null }); files.push(await jsonDraft("plan.json", outputs));
  return { outputs, files, size: scenes.length, units: animated.map(scene => ({ key: scene.id, outputs: asJsonObject(scene) })) };
}
