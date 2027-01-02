import { jobProgress, resumeBudgetJob } from "@/server/repository/job-progress.repository";
import { narrationCharacters, spendingSignature, spendingMode } from "@/server/domain/production-spending";
import { fixtureVoiceRates } from "@/constants/production-cost.constant";
import { resolveAutomaticVoice } from "@/server/domain/automatic-voice-choice";
import { reusableShortStages } from "@/server/pipeline/short-reuse";
import { automaticShort } from "@/server/pipeline/automatic-short";
import { castAssetProof } from "@/server/pipeline/cast-evidence";
import { createHash } from "node:crypto";
import { assertCastProductionReady } from "./cast.service";
import { z } from "zod";
import { PIPELINE } from "@/constants/pipeline.constant";
import { SIGNAL_FOR_MESSAGES } from "@/constants/jobs.constant";
import { getPrisma } from "@/lib/prisma";
import type { Job, Prisma } from "@/generated/prisma/client";
import { providerMode } from "@/server/config/worker";
import { createJobInput, type stageKey, type VerticalStep, VERTICAL_STEPS, viewJob } from "@/server/domain/job";
import { asJsonObject, type JsonObject } from "@/server/domain/json";
import { canonicalJson, restoreSnapshot, snapshot } from "@/server/domain/legacy-json";
import { pipelineSignatures } from "@/server/domain/pipeline";
import { signedProjectSteps } from "@/server/domain/project-view";
import { voiceCost } from "@/server/domain/money";
import { imageOptions } from "@/server/domain/visual";
import { MOODBOARD_AXES, moodboardAxis } from "@/server/domain/moodboard";
import { LOCAL_VOICE_PENDING } from "@/constants/story.constant";
import { defaultVoice, speechModel } from "@/schemas/speech.schema";
import { ApiError } from "@/server/errors/api-error";
import { notFound } from "@/server/http/route";
import { briefOptions, calculateBrief, ingest, selectModel, voiceOptions } from "@/server/pipeline/text";
import { assertReviewedOperations, performanceSamples, speechRate, voiceRate } from "@/server/repository/accounting.repository";
import { findProject, findActivePreset, saveStepFields, touchProject, type ProjectDetails } from "@/server/repository/project.repository";
import { assertProjectIdle, cancelJob, findDedupe, getStudioJob, insertJob, JOB_KEY_CONFLICT, listStudioJobs } from "@/server/repository/job.repository";
import { writeStudio } from "@/server/repository/studio.repository";
import { signatureParameters } from "@/server/domain/signature-parameters";
import { motionPlan } from "@/schemas/motion.schema";
import { hybridDirection } from "@/schemas/hybrid.schema";
type Command = z.output<typeof createJobInput>;
type Database = Prisma.TransactionClient;
const labels = { ingesta: "Material", brief: "Brief", guion: "Guion", voz: "Voz", revision_audio: "Revisión de audio",
  assets: "Imágenes", callouts: "Composición", render: "Montaje" } as const;
const defaultMs = { ingesta: 1500, brief: 2000, guion: 60_000, voz: 25_000, revision_audio: 3000, assets: 60_000, callouts: 5000, render: 60_000 };
const NO_WORK = new ApiError(400, "NO_WORK", "No hay pasos pendientes para generar.");
const MISSING_DEPENDENCIES = new ApiError(409, "MISSING_DEPENDENCIES", "Ejecutá primero las dependencias del paso.");
const MISSING_ACTIVE = new ApiError(409, "MISSING_ACTIVE_VERSION", "Primero generá una versión del guion o del audio.");
const MISSING_OPTIONS = new ApiError(400, "INVALID_JOB", "Faltan opciones para el tipo de trabajo solicitado.");
const INVALID_PROJECT_INPUT = new ApiError(400, "INVALID_STAGE_INPUT", "El material o los ajustes de la etapa no son válidos.");
const blockedMutation = new ApiError(400, "INVALID_STAGE_OPTIONS", "Las opciones no corresponden a un paso que pueda ejecutarse en esta fase.");
type StageGroup = z.output<typeof stageKey>;
const audioStages = VERTICAL_STEPS.slice(0, 5);
function stageGroup(name: StageGroup): VerticalStep[] {
  if (name === "origen") return ["ingesta"];
  if (name === "guion") return ["brief", "guion"];
  if (name === "voz") return ["voz", "revision_audio"];
  if (name === "imagenes") return ["assets"];
  if (name === "callouts") return ["callouts"];
  if (name === "montaje") return ["render"];
  return [...VERTICAL_STEPS];
}
export function chainSteps(input: { pasos?: VerticalStep[]; pestanas?: StageGroup[] | StageGroup; tanda?: StageGroup }): VerticalStep[] | undefined {
  if (input.pasos) return input.pasos;
  if (input.tanda) return stageGroup(input.tanda);
  const tabs = input.pestanas;
  if (!tabs) return undefined;
  if (Array.isArray(tabs)) return tabs.flatMap(stageGroup);
  return stageGroup(tabs);
}
function directSelection(command: Command): VerticalStep[] {
  const specific = command.opciones.selected;
  const kind = command.tipo;
  if (kind === "preview" || kind === "voice-design") return ["voz"];
  if (kind === "rewrite") return ["guion"];
  if (kind === "rerecord") return ["voz", "revision_audio"];
  if (["style-guide", "catalog-design", "moodboard", "visual-proposal", "cast-frame"].includes(kind)) return ["assets"];
  if (kind === "step") {
    if (specific?.length !== 1) throw MISSING_OPTIONS;
    return specific;
  }
  return specific ?? [...audioStages];
}
function expandDependencies(selected: VerticalStep[]): Set<string> {
  const desired = new Set<string>();
  function add(key: VerticalStep) {
    if (desired.has(key)) return;
    for (const dep of PIPELINE[key].dependencies) {
      const supported = VERTICAL_STEPS.find((step) => step === dep);
      if (supported) add(supported);
    }
    desired.add(key);
  }
  for (const step of selected) add(step);
  return desired;
}
function calculatePlan(project: ProjectDetails, command: Command) {
  if (asJsonObject(project.config).short_rehearsal) throw new ApiError(409, "REHEARSAL_READ_ONLY", "Esta copia es un ensayo con materiales guardados. Reproducila desde Shorts; no admite generación ni exportación.");
  const signed = signedProjectSteps(project.steps);
  const changed = new Map<string, { json: JsonObject; exact: string | null; stepId: string }>();
  const kind = command.tipo;
  const selected = directSelection(command);
  const overrides = command.opciones.overrides;
  if (!["pipeline", "step"].includes(kind) && Object.keys(overrides).length) throw blockedMutation;
  for (const key of VERTICAL_STEPS) {
    const incoming = overrides[key];
    const step = project.steps.find((row) => row.key === key);
    const current = signed.get(key);
    if (!incoming || !step || !current) continue;
    const previous = current.params;
    let reference = previous;
    const activeVersion = step.versions.find((version) => version.number === step.activeNumber);
    if (activeVersion) reference = restoreSnapshot(asJsonObject(activeVersion.params), activeVersion.paramsExact);
    const candidate = signatureParameters(key, { ...previous, ...incoming }, reference);
    const normalized = snapshot(candidate);
    if (canonicalJson(candidate) === canonicalJson(previous)) continue;
    signed.set(key, { ...current, params: candidate });
    changed.set(key, { ...normalized, stepId: step.id });
  }
  const graph = pipelineSignatures(signed);
  if (kind === "preview" && !command.opciones.preview) throw MISSING_OPTIONS;
  if (kind === "voice-design" && !command.opciones.note) throw MISSING_OPTIONS;
  if (kind === "rewrite" && (!command.opciones.blocks?.length || !command.opciones.note)) throw MISSING_OPTIONS;
  if (kind === "rerecord" && !command.opciones.section) throw MISSING_OPTIONS;
  if (kind === "rewrite" && !signed.get("guion")?.active) throw MISSING_ACTIVE;
  if (kind === "rerecord" && (!signed.get("voz")?.active || graph.status("voz") !== "listo")) throw MISSING_ACTIVE;
  if (kind === "step" && PIPELINE[selected[0]].dependencies.some((dep) => graph.status(dep) !== "listo")) throw MISSING_DEPENDENCIES;
  let steps = selected;
  if (kind === "pipeline") {
    const wanted = expandDependencies(selected);
    const preserved = Object.keys(overrides.guion ?? {}).length ? new Set<VerticalStep>() : reusableShortStages(project, selected, command.opciones.mode, signed, command.opciones.preset);
    let needsCastAssets = false;
    if (wanted.has("assets")) {
      try { if (!automaticShort(project.config)) castAssetProof({ project }, project.steps.find(step => step.key === "assets")?.outputs ?? {}); }
      catch { needsCastAssets = true; }
    }
    const scheduled: VerticalStep[] = [];
    for (const key of VERTICAL_STEPS) {
      if (!wanted.has(key) || preserved.has(key)) continue;
      const upstreamChange = PIPELINE[key].dependencies.some((dependency) => scheduled.some((step) => step === dependency));
      if (graph.status(key) !== "listo" || (key === "assets" && needsCastAssets) || upstreamChange || (selected.includes(key) && (command.opciones.mode === "todo" || key === "render"))) scheduled.push(key);
    }
    steps = scheduled;
  }
  const takesInput = steps.some((step) => step === "ingesta" || step === "guion") && ["pipeline", "step"].includes(kind);
  if (takesInput) {
    try {
      ingest(snapshot(signed.get("ingesta")?.params ?? {}).json, project.name);
    } catch {
      throw INVALID_PROJECT_INPUT;
    }
  }
  return { signed, changed, steps };
}

function voiceFromPreset(data: JsonObject): JsonObject {
  if (data.voz) return asJsonObject(data.voz);
  return data;
}
async function planDetails(database: Database, studioId: string, project: ProjectDetails, command: Command) {
  const plan = calculatePlan(project, command);
  if (!plan.steps.includes("assets") && plan.steps.some(step => step === "callouts" || step === "render")) {
    try { if (!automaticShort(project.config)) castAssetProof({ project }, project.steps.find(step => step.key === "assets")?.outputs ?? {}); }
    catch { throw new ApiError(409, "CAST_FRAME_REQUIRED", "El montaje anterior no acredita tu elenco. Reanudá desde Imágenes para reconstruir sus fotogramas, conservando guion, voz y video anterior."); }
  }
  const visualParams = snapshot(plan.signed.get("assets")?.params ?? {}).json;
  if (plan.steps.includes("assets") && command.tipo !== "cast-frame" && !automaticShort(project.config)) assertCastProductionReady(project.config, visualParams.modo_visual);
  const hybrid = visualParams.modo_visual === "hibrido";
  const layered = hybrid || visualParams.modo_visual === "capas" || automaticShort(project.config);
  if (command.tipo === "cast-frame") {
    if (!Array.isArray(asJsonObject(project.config).elenco) || !Array.from(asJsonObject(project.config).elenco as unknown[]).length) throw new ApiError(409, "CAST_REQUIRED", "Cargá al menos un personaje en Material → Elenco.");
    if (!/^S00[1-6]$/.test(String(command.opciones.visual?.escena))) throw MISSING_OPTIONS;

  }
  if (layered && !automaticShort(project.config) && command.tipo !== "cast-frame" && plan.steps.some((step) => ["assets", "callouts", "render"].includes(step))) {
    const movement = motionPlan.safeParse(snapshot(plan.signed.get("callouts")?.params ?? {}).json.plan_movimiento ?? visualParams.plan_movimiento ?? asJsonObject(project.steps.find((step) => step.key === "guion")?.outputs ?? {}).plan_movimiento);
    const brief = calculateBrief(snapshot(plan.signed.get("brief")?.params ?? {}).json);
    if (hybrid && (brief.formato !== "vertical" || brief.duracion_objetivo_s !== 30)) throw new ApiError(400, "HYBRID_FORMAT", "El híbrido automático requiere 30 segundos en formato vertical.");
    if (!hybrid && (!movement.success || brief.formato !== "vertical" || movement.data.escenas.length !== brief.duracion_objetivo_s / 5 || movement.data.escenas.some((scene, i) => scene.id !== `S${String(i + 1).padStart(3, "0")}`))) throw new ApiError(400, "MOTION_PLAN_REQUIRED", "Revisá y guardá las acciones de todas las escenas en Escenas animadas antes de continuar. No se inició ningún proveedor.");
  }
  const mode = providerMode();
  const voiceParams = snapshot(plan.signed.get("voz")?.params ?? {}).json;
  const briefParams = snapshot(plan.signed.get("brief")?.params ?? {}).json;
  const brief = command.tipo === "cast-frame" ? calculateBrief({ formato: "vertical", duracion_objetivo_s: 30 }) : calculateBrief(briefParams);
  let presetVoice: JsonObject = {};
  if (command.opciones.preset) {
    const preset = await findActivePreset(database, studioId, command.opciones.preset);
    if (!preset) notFound();
    presetVoice = voiceFromPreset(asJsonObject(preset.data));
  }
  const modality = spendingMode(project.config);
  let savedAutomaticVoice: JsonObject = {};
  if (automaticShort(project.config) || modality === "local") {
    savedAutomaticVoice = asJsonObject(asJsonObject(project.config).voz_automatica ?? {});
  }
  const voiceInput = { idioma: brief.idioma_salida, ...resolveAutomaticVoice(savedAutomaticVoice, voiceParams, project.steps.find(s=>s.key==="guion")?.outputs, Boolean(project.steps.find(s=>s.key==="voz")?.activeNumber)), ...presetVoice, ...command.opciones.preview?.params };
  if (modality === "local" && plan.steps.includes("voz")) {
    if (mode === "live") throw new ApiError(409, "LOCAL_VOICE_PENDING", LOCAL_VOICE_PENDING);
    const model = speechModel.safeParse(savedAutomaticVoice.modelo_openrouter).data ?? defaultVoice.modelo_openrouter;
    Object.assign(voiceInput, defaultVoice, { modelo_openrouter: model, idioma: "es" });
  }
  const effectiveVoice = voiceOptions.parse(command.tipo === "cast-frame" ? {} : voiceInput);
  if (command.opciones.preview?.voz_id) effectiveVoice.voz_id = command.opciones.preview.voz_id;
  const model = command.tipo === "cast-frame" ? { model: "gpt-6-luna", effort: "medium" } : selectModel(snapshot(plan.signed.get("guion")?.params ?? {}).json, command.opciones.adjustment);
  const usesVoice = plan.steps.includes("voz") && command.tipo !== "voice-design";
  if (usesVoice && mode !== "fixture" && effectiveVoice.proveedor === "cartesia") throw new ApiError(409, "OPENROUTER_VOICE_REQUIRED", "Seleccioná una voz de OpenRouter antes de regenerar el audio histórico.");
  let usesCodex = command.tipo === "cast-frame" || (hybrid && plan.steps.includes("assets") && Boolean(visualParams.referencia_huella || visualParams.elenco_huella)) || command.tipo === "voice-design" || command.tipo === "rewrite" ||
    command.tipo === "style-guide" || command.tipo === "catalog-design" ||
    (command.tipo === "visual-proposal" && command.opciones.visual?.tipo !== "conservacion") ||
    (command.tipo === "rerecord" && Boolean(command.opciones.note)) ||
    (plan.steps.includes("guion") && !snapshot(plan.signed.get("guion")?.params ?? {}).json.guion_propio) ||
    (hybrid && plan.steps.includes("assets") && !hybridDirection.safeParse(asJsonObject(project.steps.find((step) => step.key === "guion")?.outputs ?? {}).direccion_hibrida).success && !hybridDirection.safeParse(asJsonObject(project.steps.find((step) => step.key === "assets")?.outputs ?? {}).direccion_hibrida).success);
  if (command.tipo === "cast-frame") usesCodex = false;
  let estimatedCharacters = Math.ceil(brief.palabras_maximo * 7);
  if (command.tipo === "preview") {
    const limit = Math.round((command.opciones.preview?.segundos ?? 12) * 18);
    estimatedCharacters = Math.min(limit, command.opciones.preview?.texto?.length ?? limit);
  } else if (command.tipo === "rerecord") {
    const voice = project.steps.find((step) => step.key === "voz");
    const audio = asJsonObject(voice?.outputs ?? {});
    const parsed = z.object({
      secciones: z.array(z.object({ id: z.string(), bloques: z.array(z.string()) })).optional(),
      bloques: z.array(z.object({ id: z.string(), texto: z.string() })).optional(),
    }).parse(audio);
    const selected = parsed.secciones?.find((entry) => entry.id === command.opciones.section);
    if (parsed.secciones?.length && !selected) throw new ApiError(404, "UNKNOWN_SECTION", "La sección de voz no existe.");
    if (selected) estimatedCharacters = parsed.bloques?.filter((block) => selected.bloques.includes(block.id))
      .reduce((total, block) => total + Array.from(block.texto).length + 1, 0) ?? estimatedCharacters;
    if (command.opciones.note) estimatedCharacters = Math.min(4500, estimatedCharacters * 2);
  } else if (usesVoice) {
    const script = project.steps.find((step) => step.key === "guion");
    const characters = narrationCharacters(asJsonObject(script?.outputs ?? {}).bloques);
    if (characters && !plan.steps.includes("guion")) estimatedCharacters = characters;
  }
  let rate: string | null = null;
  if (usesVoice) {
    if (effectiveVoice.proveedor !== "openrouter") rate = voiceRate();
    else if (mode === "fixture") rate = fixtureVoiceRates.get(effectiveVoice.modelo_openrouter ?? "") ?? null;
    else if (effectiveVoice.modelo_openrouter) rate = await speechRate(database, studioId, effectiveVoice.modelo_openrouter);
  }
  let estimatedUsd: string | null = null;
  if (usesVoice && rate) estimatedUsd = voiceCost(rate, estimatedCharacters);
  if (!usesVoice) estimatedUsd = "0";
  const usesImage = modality !== "local" && (command.tipo === "cast-frame" || !layered && (command.tipo === "moodboard" || (plan.steps.includes("assets") && ["step", "pipeline"].includes(command.tipo))));
  const usesRender = plan.steps.includes("render");
  let imageRate: string | undefined;
  let imageEstimate: string | null = "0";
  if (usesImage && command.tipo !== "cast-frame") {
    const settings = imageOptions({ ...snapshot(plan.signed.get("assets")?.params ?? {}).json, ...command.opciones.visual });
    if (settings.referencias.length > settings.model.referencias) throw new ApiError(400, "OPENROUTER_REFERENCES", "El modelo elegido admite menos referencias.");
    imageRate = mode === "fixture" ? settings.unitPrice : undefined;
    const current = project.steps.find((row) => row.key === "assets");
    const stored = z.array(z.unknown()).safeParse(asJsonObject(current?.outputs ?? {}).escenas).data;
    const suggested = Math.max(1, Math.ceil(brief.duracion_objetivo_s / 8));
    const requested = command.opciones.units?.length ?? stored?.length ?? suggested;
    let images = requested;
    if (command.tipo === "moodboard") images = z.array(moodboardAxis).safeParse(command.opciones.visual?.ejes).data?.length ?? MOODBOARD_AXES.length;
    imageEstimate = imageRate ? voiceCost(imageRate, images) : null;
  }
  const stageMs: number[] = [];
  for (const step of plan.steps) {
    const recent = await performanceSamples(database, studioId, step);
    const times = recent.map((sample) => sample.elapsedMs).sort((left, right) => left - right);
    stageMs.push(Math.max(100, times[Math.floor(times.length / 2)] ?? defaultMs[step]));
  }
  const payload = asJsonObject({
    providerMode: mode, adjustment: { model: model.model, effort: model.effort }, effectiveVoice, title: project.name,
    estimatedUsd, rateUsd: rate, stageMs,
    ...Object.fromEntries(Object.entries({
      preview: command.opciones.preview, blocks: command.opciones.blocks, note: command.opciones.note,
      section: command.opciones.section, voiceLanguage: command.opciones.voiceLanguage, preset: command.opciones.preset,
      units: command.opciones.units, visual: command.opciones.visual, imageRate,
    }).filter(([, value]) => value != null)),
  });
  let reportedCharacters = 0;
  const impedimentos: { que: string }[] = [];
  if (usesVoice && rate == null) impedimentos.push({ que: "Configurá el precio por carácter del modelo de voz de OpenRouter." });
  if (usesVoice) reportedCharacters = estimatedCharacters;
  const summary = {
    pasos: plan.steps, tareas: plan.steps.map((step, index) => ({ id: step, nombre: labels[step], segundos: stageMs[index] / 1000 })),
    segundos: stageMs.reduce((total, time) => total + time, 0) / 1000,
    caracteres_voz: reportedCharacters, impedimentos,
    modalidad: modality, voz_usd: estimatedUsd, imagenes_usd: imageEstimate,
  };
  if(asJsonObject(project.config).editorial_fotograma_v1===true&&command.opciones.selected?.length&&command.opciones.selected.every(step=>["assets","callouts","render"].includes(step))&&plan.steps.some(step=>!["assets","callouts","render"].includes(step)))throw new ApiError(409,"EDITORIAL_AUDIO_REQUIRED","La voz o el guion no están vigentes. Revisalos antes de animar; no se programa otra síntesis.");
  return { ...plan, payload, summary, usesVoice, usesCodex, usesImage, usesRender, imageEstimate, rate, estimatedUsd, mode };
}
export async function planJob(studioId: string, command: Command) {
  const project = await findProject(studioId, command.proyecto);
  if (!project) notFound();
  return (await planDetails(getPrisma(), studioId, project, command)).summary;
}
export function queuedResponse(job: Job) {
  return {
    trabajo_id: job.id, proyecto: job.projectKey, paso: job.phase ?? job.steps[0],
    eventos: `/api/trabajos/${job.id}/eventos`, estado: viewJob(job).estado, trabajo: viewJob(job),
  };
}
export async function enqueueJob(studioId: string, command: Command, dedupeKey?: string) {
  const input = createHash("sha256").update(canonicalJson(asJsonObject(JSON.parse(JSON.stringify(command))))).digest("hex");
  return writeStudio(studioId, async (database) => {
    if (dedupeKey) {
      const previous = await findDedupe(database, studioId, dedupeKey);
      if (previous) {
        if (previous.inputHash !== input) throw JOB_KEY_CONFLICT;
        return queuedResponse(previous);
      }
    }
    const project = await findProject(studioId, command.proyecto, database);
    if (!project) notFound();
    await assertProjectIdle(database, project.id);
    const plan = await planDetails(database, studioId, project, command);
    if (!plan.steps.length) throw NO_WORK;
    if (plan.usesVoice && plan.rate == null) throw new ApiError(409, "PRICE_UNKNOWN", "Configurá la tarifa de voz de OpenRouter para este modelo.");
    if (plan.usesVoice || plan.usesImage) {
      await assertReviewedOperations(database, project.id);
    }
    for (const state of plan.changed.values()) {
      await saveStepFields(database, state.stepId, { params: state.json, paramsExact: state.exact });
    }
    if (plan.changed.size) await touchProject(database, project.id);
    const job = await insertJob(database, {
      studioId, projectId: project.id, projectKey: project.publicId, kind: command.tipo, payload: { ...plan.payload, spendingSignature: spendingSignature({
        config: project.config, steps: [{ key: "voz", params: snapshot(plan.signed.get("voz")?.params ?? {}).json }],
      }) },
      steps: plan.steps, message: SIGNAL_FOR_MESSAGES.queued, estimatedMs: Math.round(plan.summary.segundos * 1000),
      usesCodex: plan.usesCodex, usesVoice: plan.usesVoice, usesImage: plan.usesImage, usesRender: plan.usesRender, dedupeKey, inputHash: input,
    });
    return { ...queuedResponse(job), plan: plan.summary };
  });
}
export async function readJobProgress(studioId: string, id: string) {
  return await jobProgress(studioId, id) ?? notFound();
}
export async function resumeJob(studioId: string, id: string) {
  return await resumeBudgetJob(studioId, id) ?? notFound();
}
export async function jobInfo(studioId: string, id: string) {
  const job = await getStudioJob(studioId, id);
  if (!job) notFound();
  return job;
}
export async function jobsForStudio(studioId: string, project?: string, active = false) {
  if (project && !await findProject(studioId, project)) notFound();
  return { trabajos: (await listStudioJobs(studioId, project, active)).map(viewJob) };
}
export async function requestCancellation(studioId: string, id: string) {
  const outcome = await cancelJob(studioId, id);
  if (!outcome) notFound();
  return { trabajo_id: id, cancelacion_pedida: outcome.accepted, estado: viewJob(outcome.job).estado };
}
export function studioEstimate(raw: JsonObject) {
  const parsed = briefOptions.parse(raw);
  const brief = calculateBrief(parsed);
  const characters = Math.ceil(brief.palabras_maximo * 7);
  return { ...brief, caracteres_voz: characters };
}
