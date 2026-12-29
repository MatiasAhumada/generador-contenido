import { createHash } from "node:crypto";
import { z } from "zod";
import { motionPlan } from "@/schemas/motion.schema";
import { asJsonObject } from "@/server/domain/json";
import { moodboardKey } from "@/server/domain/moodboard";
import { canonicalJson } from "@/server/domain/legacy-json";
import { presetIdSchema } from "@/server/domain/project-input";
import { cameraMovement, cameraWindow, cardSchema, composition, graphicsOptions, imageOptions, sceneSchema, transition, unitFor, unitsOf, visualFeedback,
  type CameraMovement, type Composition, type Scene } from "@/server/domain/visual";
import type { ProjectDetails } from "@/server/repository/project.repository";
import { StageFailure } from "@/server/errors/job-errors";
import { wordMark, type WordMark } from "@/server/domain/pcm";
import { readBlob } from "@/server/storage/media";
import { projectArtifact, stepOutputs, stepParams } from "./context";
import { moodboardByKey } from "@/server/repository/moodboard.repository";
import { shortProfile } from "@/server/domain/short";
import { shortPlanSchema } from "@/schemas/short.schema";
import { cartoonAnimation } from "@/schemas/automatic-short.schema";
import { SHORT_SCENE_SECONDS } from "@/constants/shorts.constant";

const audioSchema = z.object({ simulado: z.boolean().optional(), estimadas:z.boolean().optional(), pista: z.string().min(1), duracion: z.number().positive().max(7200),
  bloques: z.array(z.object({ id: z.string(), texto: z.string(), t_in: z.number().nullish(), t_out: z.number().nullish() })).max(1200),
  palabras: z.array(wordMark).max(90_000).default([]),
});
const maxSceneSeconds = z.number().min(2).max(30).default(8);
const sceneArray = z.array(sceneSchema).min(1).max(600);
const compositionArray = z.array(composition).min(1).max(600);

export function captionEnd(group: WordMark[], cut: number, nextStart = cut) {
  return Math.min(cut, nextStart, Math.max(group.at(-1)?.e ?? group[0].e, group[0].s + 0.12));
}

export function visualHash(value: unknown) {
  return createHash("sha256").update(canonicalJson(asJsonObject(value))).digest("hex");
}

export async function sourceAudio(project: ProjectDetails) {
  const reviewed = audioSchema.safeParse(stepOutputs(project, "revision_audio"));
  const original = audioSchema.safeParse(stepOutputs(project, "voz"));
  const review = project.steps.find((row) => row.key === "revision_audio");
  const voice = project.steps.find((row) => row.key === "voz");
  if (reviewed.success && review?.activeNumber && (review.versions.find((version) => version.number === review.activeNumber)?.createdAt.getTime() ?? 0) >=
    (voice?.versions.find((version) => version.number === voice.activeNumber)?.createdAt.getTime() ?? 0)) return reviewed.data;
  if (original.success) return original.data;
  for (const key of ["revision_audio", "voz"] as const) {
    const step = project.steps.find((row) => row.key === key);
    if (!step?.activeNumber) continue;
    const path = `pasos/${key}/v${step.activeNumber}/`;
    const outputs = asJsonObject(step.outputs);
    const metaPath = project.files.find((file) => file.path === `${path}audio_meta.json`)?.path;
    const declared = z.string().safeParse(outputs.pista ?? outputs.wav).data?.replace(/\\/g, "/");
    const found = project.files.find((file) => file.path.startsWith(path) && file.path.endsWith(".wav"));
    const audioPath = declared && project.files.some((file) => file.path === declared || declared.endsWith(`/${file.path}`)) ? declared : found?.path;
    if (!metaPath || !audioPath) continue;
    const metadata = await projectArtifact({ project }, metaPath);
    const source = asJsonObject(JSON.parse((await readBlob(metadata.checksum)).toString("utf8")));
    const mapped = audioSchema.safeParse({ ...source, pista: audioPath });
    if (mapped.success) return mapped.data;
  }
  throw new StageFailure("VISUAL_AUDIO_REQUIRED", "El montaje necesita una toma de voz con marcas válidas.");
}

export function projectFormat(project: ProjectDetails) {
  const brief = stepParams(project, "brief");
  if (brief.formato !== "horizontal" && brief.formato !== "vertical") {
    const historical = z.tuple([z.number(), z.number()]).safeParse(stepParams(project, "render").resolucion ?? stepOutputs(project, "render").resolucion);
    if (historical.success) return historical.data[0] > historical.data[1] ? "horizontal" : "vertical";
  }
  return brief.formato === "horizontal" ? "horizontal" : "vertical";
}

export async function planScenes(project: ProjectDetails, references: string[], mode: string, units?: Map<string, string[]>): Promise<Scene[]> {
  const short = shortProfile(project.config);
  const shortPlan = shortPlanSchema.safeParse(stepOutputs(project, "guion").short_plan).data;
  const audio = await sourceAudio(project);
  const params = stepParams(project, "assets");
  const options = imageOptions(params);
  const moodboard = await moodboardByKey(project.studioId, moodboardKey(references));
  const moodboardRevision = moodboard?.revision ?? options.moodboardRevision;
  const unitOptions = unitsOf(params.unidades);
  let threshold = maxSceneSeconds.parse(params.max_s);
  if (short) threshold = SHORT_SCENE_SECONDS;
  const blocks = audio.bloques.filter((block) => block.t_in != null && block.t_out != null);
  if (!blocks.length) throw new StageFailure("VISUAL_NO_TIMINGS", "La voz no contiene bloques con tiempos para montar.");
  const scenes: Scene[] = [];
  for (const [index, block] of blocks.entries()) {
    let start = 0;
    if (index) start = Math.max(0, block.t_in ?? 0);
    const next = blocks[index + 1]?.t_in ?? audio.duracion;
    let end = Math.min(audio.duracion, next);
    if (short) { start = index ? Math.max(0, block.t_in ?? 0) : 0; end = Math.min(audio.duracion, blocks[index + 1]?.t_in ?? audio.duracion); }
    if (end - start < 0.05) continue;
    const count = short ? 1 : Math.ceil((end - start) / threshold);
    for (let segment = 0; segment < count; segment++) {
      const id = `S${String(scenes.length + 1).padStart(3, "0")}`;
      const from = start + (end - start) * segment / count;
      const until = start + (end - start) * (segment + 1) / count;
      const marked = audio.palabras.filter((mark) => mark.s >= from && mark.s < until).map((mark) => mark.w).join(" ");
      const text = marked || block.texto;
      const unit = unitFor(unitOptions, id);
      const script = z.string().safeParse(unit.redactor).data ?? options.redactor[id];
      const hint = z.string().safeParse(unit.direccion).data ?? options.direccion[id];
      const planned = shortPlan?.bloques.find((entry) => entry.id === block.id);
      const direction = script || hint || planned?.direccion || "";
      const cartela = Object.hasOwn(unit, "cartela") ? cardSchema.safeParse(unit.cartela).data : options.cartelas[id];
      const fingerprint = visualHash({ id, text, direction, cartela: cartela ?? null, mode, ref: [...references, ...(units?.get(id) ?? [])],
        style: options.guia, moodboardRevision, instructions: options.instrucciones, catalog: options.catalogo,
        model: options.modelo_openrouter, resolution: options.resolution, format: projectFormat(project), intento: unit.intento ?? null,
        feedback: [...visualFeedback(params.feedback), ...visualFeedback(unit.feedback)] });
      const camera: Record<string, CameraMovement> = {
        acercar: { ventana_ini: [0, 0, 1, 1], ventana_fin: [0.06, 0.06, 0.88, 0.88] },
        alejar: { ventana_ini: [0.06, 0.06, 0.88, 0.88], ventana_fin: [0, 0, 1, 1] },
        panorama: { ventana_ini: [0, 0.04, 0.88, 0.88], ventana_fin: [0.12, 0.04, 0.88, 0.88] },
      };
      scenes.push({ id, bloque: block.id, t_in: from, t_out: until, texto: text, direccion: direction, huella: fingerprint,
        ...(cartela && { cartela }), ...(planned && { movimiento: camera[planned.camara] }) });
    }
  }
  return sceneArray.parse(scenes);
}

export function storedScenes(project: ProjectDetails) {
  return sceneArray.safeParse(stepOutputs(project, "assets").escenas);
}

const olderPlan = z.object({ escenas: z.array(z.object({ id: z.string(), narracion: z.string().default(""), t_in: z.number(), t_out: z.number(),
  origen: z.object({ bloque: z.string().optional() }).optional(), cartela: z.record(z.string(), z.json()).nullish() })).min(1).max(600) });

export async function loadScenes(project: ProjectDetails): Promise<Scene[]> {
  const saved = storedScenes(project);
  if (saved.success) return saved.data;
  const step = project.steps.find((row) => row.key === "assets");
  if (!step?.activeNumber) return [];
  const path = `pasos/assets/v${step.activeNumber}`;
  if (!project.files.some((file) => file.path === `${path}/plan.json`)) return [];
  const artifact = await projectArtifact({ project }, `${path}/plan.json`);
  const plan = olderPlan.safeParse(JSON.parse((await readBlob(artifact.checksum)).toString("utf8")));
  if (!plan.success) return [];
  const inventory = new Set(project.files.map((file) => file.path));
  return plan.data.escenas.map((scene) => {
    const image = ["webp", "png", "jpg", "jpeg"].map((extension) => `${path}/escenas/${scene.id}.${extension}`).find((file) => inventory.has(file));
    const card = cardSchema.safeParse(scene.cartela ?? {});
    return sceneSchema.parse({ id: scene.id, bloque: scene.origen?.bloque || scene.id, t_in: scene.t_in, t_out: scene.t_out,
      texto: scene.narracion, direccion: "", huella: visualHash({ legacy: path, id: scene.id, image: image ?? null }),
      ...(image && { imagen: image }), ...(card.success && { cartela: card.data }) });
  });
}

export function storedCompositions(project: ProjectDetails) {
  return compositionArray.safeParse(stepOutputs(project, "callouts").escenas);
}

const legacyMovementDocument = z.object({ movimientos: z.array(z.object({ id: presetIdSchema,
  ventana_ini: cameraWindow, ventana_fin: cameraWindow }).loose()).max(600) });

async function storedMovements(project: ProjectDetails): Promise<Map<string, CameraMovement>> {
  const step = project.steps.find((row) => row.key === "callouts");
  if (!step?.activeNumber) return new Map();
  const declared = z.string().safeParse(asJsonObject(step.outputs).movimiento).data?.replace(/\\/g, "/");
  const path = project.files.find((file) => declared && (file.path === declared || declared.endsWith(`/${file.path}`) || file.path.endsWith(`/${declared}`)))?.path ??
    project.files.find((file) => file.path === `pasos/callouts/v${step.activeNumber}/movimiento.json`)?.path;
  if (!path) return new Map();
  try {
    const artifact = await projectArtifact({ project }, path);
    const document = legacyMovementDocument.parse(JSON.parse((await readBlob(artifact.checksum)).toString("utf8")));
    return new Map(document.movimientos.map((entry) => [entry.id, cameraMovement.parse(entry)]));
  } catch {
    return new Map();
  }
}

function defaultMovement(scene: Scene): CameraMovement {
  const seed = Number.parseInt(scene.huella.slice(0, 8), 16);
  const startSpan = 0.94;
  const endSpan = seed % 2 ? 0.84 : 0.99;
  const startX = 0.03 + ((seed >>> 8) % 7) / 100;
  const startY = 0.03 + ((seed >>> 12) % 7) / 100;
  const directionX = seed % 4 < 2 ? 1 : -1;
  const directionY = seed % 8 < 4 ? -1 : 1;
  const window = (x: number, y: number, span: number): [number, number, number, number] => [
    Math.min(Math.max(x, 0), 1 - span), Math.min(Math.max(y, 0), 1 - span), span, span,
  ];
  return { ventana_ini: window(startX, startY, startSpan),
    ventana_fin: window(startX + directionX * 0.035, startY + directionY * 0.035, endSpan) };
}

export async function composeScenes(project: ProjectDetails): Promise<Composition[]> {
  const scenes = await loadScenes(project);
  if (!scenes.length) throw new StageFailure("MISSING_SCENES", "Generá las imágenes antes de componer los planos.");
  const params = stepParams(project, "callouts");
  const motion = motionPlan.safeParse(params.plan_movimiento).data;
  const graphics = graphicsOptions.parse(params);
  const unitOptions = unitsOf(params.unidades);
  const audio = await sourceAudio(project);
  const movements = await storedMovements(project);
  return scenes.map((scene) => {
    const unit = unitFor(unitOptions, scene.id);
    const marks = audio.palabras.filter((word) => word.s >= scene.t_in && word.s < scene.t_out);
    const captions: Composition["subtitulos"] = [];
    if (graphics.subtitulos && (asJsonObject(project.config).guion_verificable || !scene.animacion || !("subtitulos" in scene.animacion) || scene.animacion.subtitulos)) {
      const groupSize = asJsonObject(project.config).historias_animadas === true ? 3 : 5;
      for (let i = 0; i < marks.length; i += groupSize) {
        const group = marks.slice(i, i + groupSize);
        const end = captionEnd(group, scene.t_out, marks[i + groupSize]?.s);
        const text = group.map((word) => word.w).join(" ").slice(0, 200);
        if (end > group[0].s && text) captions.push({ t_in: group[0].s, t_out: end, texto: text });
      }
      const corrected = z.string().trim().max(200).safeParse(unit.subtitulo).data;
      if (corrected !== undefined) {
        captions.length = 0;
        if (corrected) captions.push({ t_in: scene.t_in, t_out: scene.t_out, texto: corrected });
      }
    }
    let animation = scene.animacion;
    if (animation && motion) {
      const action = motion.escenas.find((entry) => entry.id === scene.id);
      if (action) animation = { ...action, entorno: motion.entorno };
    }
    const requestedTransition = transition.safeParse(unit.transicion).data;
    if (cartoonAnimation.safeParse(animation).success && requestedTransition) {
      if (requestedTransition !== "corte" && requestedTransition !== "fundido") {
        throw new StageFailure("CARTOON_TRANSITION_UNSUPPORTED", `El corte ${requestedTransition} no está disponible para caricaturas 2D.`);
      }
      animation = { ...(animation as z.output<typeof cartoonAnimation>), corte: requestedTransition };
    }
    const prepared = { ...scene };
    if (scene.clip && animation && JSON.stringify(scene.animacion) !== JSON.stringify(animation)) {
      if (scene.referencia_huella) throw new StageFailure("REFERENCE_NOT_HONORED", "Regenerá Imágenes para aplicar esta actuación a la referencia; el montaje no usa un personaje genérico.");
      delete prepared.clip;
    }
    return { ...prepared, ...(animation && { animacion: animation }), movimiento: movements.get(scene.id) ?? scene.movimiento ?? defaultMovement(scene), subtitulos: captions,
      rotulo: z.string().max(100).safeParse(unit.rotulo).data ?? graphics.rotulos[scene.id] ?? "",
      transicion: cartoonAnimation.safeParse(animation).success ? (animation as z.output<typeof cartoonAnimation>).corte :
        requestedTransition ?? graphics.transicion };
  });
}
