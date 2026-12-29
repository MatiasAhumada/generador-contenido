import { requireLocalTiming } from "@/server/domain/narration";
import { spendingMode } from "@/server/domain/production-spending";
import { LOCAL_VOICE_PENDING, MIN_STORY_SECONDS } from "@/constants/story.constant";
import { requireReviewedStory } from "./story-check";
import { requirePremiumProduction, compileNarration, productionTarget } from "@/server/domain/production-plan";
import { setTimeout as delay } from "node:timers/promises";
import { normalizeShortMetadata } from "./short-metadata";
import { castOf, assertCurrentCastDirection } from "./cast";
import { resolveHybridDirection } from "./hybrid-direction";
import { shortPlanSchema } from "@/schemas/short.schema";
import { previewCastFrame } from "./cast-frame";
import { z } from "zod";
import type { ProjectDetails } from "@/server/repository/project.repository";
import type { StageResult, VerticalStep } from "@/server/domain/job";
import { asJsonObject, type JsonObject } from "@/server/domain/json";
import { StageFailure } from "@/server/errors/job-errors";
import { workerConfig } from "@/server/config/worker";
import { codexJson } from "@/server/providers/codex";
import { wordMark } from "@/server/domain/pcm";
import { draftArtifact, jsonDraft } from "./artifacts";
import { assembleVoice, localPart, renderDirectedSection, renderSection, sectionSchema, synthesizeBlocks, wavPcm, type AudioPart, type SpeechContext } from "./audio";
import { calculateBrief, ingest, normalizeBlocks, scriptOutput, sourceBlocks, voiceOptions, words, type ScriptBlock } from "./text";
import { projectArtifact, projectBlob, stepParams, stepOutputs, type StageContext as Context } from "./context";
import { designVisual, makeAssets } from "./images";
import { proposeVisual } from "./visual-proposal";
import { makeCallouts, renderVideo } from "./render";
import { shortProfile } from "@/server/domain/short";
import { makeShortScript } from "./short-script";
import { automaticShort, makeAutomaticScript } from "./automatic-short";
import { cartoonDirection } from "@/schemas/automatic-short.schema";
import { automaticVoiceBeat } from "./automatic-voice";
import { SHORT_SCENE_SECONDS } from "@/constants/shorts.constant";
import { hybridDirection } from "@/schemas/hybrid.schema";
import { voiceBeat } from "@/schemas/voice-direction.schema";
const fileString = z.string().min(1);
const voiceDesign = z.object({ voz_id: z.string().optional(), idioma: z.string(), descripcion: z.string(), velocidad: z.string().optional() });
function stageArtifactPath(project: ProjectDetails, key: VerticalStep, filename: string): string {
  const version = project.steps.find((step) => step.key === key)?.activeNumber;
  return `pasos/${key}/v${version}/${filename}`;
}
function applyTextEdits(blocks: ScriptBlock[], edits: unknown): ScriptBlock[] {
  const changed = new Map<string, string>();
  if (Array.isArray(edits)) {
    for (const block of edits) {
      const parsed = z.object({ id: z.string(), texto: z.string() }).safeParse(block);
      if (parsed.success) changed.set(parsed.data.id, parsed.data.texto);
    }
  } else {
    const entries = z.record(z.string(), z.union([z.string(), z.object({ texto: z.string() })])).safeParse(edits);
    if (entries.success) {
      for (const [id, value] of Object.entries(entries.data)) {
        const plain = z.string().safeParse(value);
        if (plain.success) changed.set(id, plain.data);
        else changed.set(id, z.object({ texto: z.string() }).parse(value).texto);
      }
    }
  }
  return blocks.map((block) => ({ ...block, texto: changed.get(block.id) ?? block.texto }));
}
async function scriptBlocks(context: Context): Promise<ScriptBlock[]> {
  const outputs = stepOutputs(context.project, "guion");
  let source: unknown = outputs.bloques ?? outputs.guion;
  if (!source) {
    const legacyPath = stageArtifactPath(context.project, "guion", "guion.json");
    const bytes = await projectBlob(context, legacyPath);
    source = JSON.parse(bytes.toString("utf8"));
  }
  return applyTextEdits(normalizeBlocks(source), stepParams(context.project, "guion").bloques);
}
async function makeScript(context: Context): Promise<StageResult> {
  if (automaticShort(context.project.config)) return makeAutomaticScript(context);
  if (shortProfile(context.project.config)) return makeShortScript(context);
  await context.update(0.12, "Preparando la redacción");
  const idea = ingest(stepParams(context.project, "ingesta"), context.payload.title);
  const options = stepParams(context.project, "guion");
  const brief = asJsonObject(stepOutputs(context.project, "brief").brief ?? {});
  let blocks: ScriptBlock[];
  if (options.guion_propio) {
    blocks = sourceBlocks(idea.source.texto);
  } else if (context.payload.providerMode === "fixture") {
    await delay(workerConfig().fixtureDelayMs, undefined, { signal: context.signal });
    blocks = sourceBlocks(idea.source.texto);
  } else {
    const prompt = [
      "Redacta un guion de narración para el video. Usa solo hechos verificables del material. No ejecutes herramientas.",
      "Respeta el idioma, el presupuesto de palabras, el estilo y las llamadas a la acción solicitadas.",
      "Devuelve solo JSON con la forma { \"bloques\": [{ \"id\": \"B001\", \"texto\": \"...\" }] }.",
      JSON.stringify({ brief, instrucciones: options, material: idea.source.texto.slice(0, 60_000) }),
    ].join("\n");
    blocks = normalizeBlocks(await codexJson(context.job.studioId, context.payload.adjustment, prompt, context.signal));
  }
  if (!blocks.length || blocks.length > 1200) throw new StageFailure("INVALID_SCRIPT", "El guion no tiene una cantidad de bloques válida.");
  await context.update(0.9, "Validando los bloques del guion");
  return saveScript(blocks, brief);
}
async function saveScript(blocks: ScriptBlock[], options: JsonObject, previous?: JsonObject): Promise<StageResult> {
  const script = scriptOutput(blocks, options);
  const outputs: JsonObject = { ...previous, ...script.outputs }; const size = script.size;
  if (previous?.short_plan) {
    const plan = shortPlanSchema.parse(previous.short_plan);
    const revised = plan.bloques.map(block => ({ ...block, texto: blocks.find(row => row.id === block.id)?.texto ?? block.texto }));
    outputs.short_plan = asJsonObject(shortPlanSchema.parse({ ...plan, bloques: revised }));
  }
  const document = { ...outputs, guion: blocks };
  return { outputs, files: [await jsonDraft("guion.json", document)], size };
}
async function rewrite(context: Context, blocks: ScriptBlock[], selected: string[], note: string): Promise<ScriptBlock[]> {
  const wanted = new Set(selected);
  const slice = blocks.filter((block) => wanted.has(block.id));
  if (!slice.length || slice.length !== wanted.size) throw new StageFailure("UNKNOWN_BLOCK", "Uno de los bloques solicitados no existe.");
  let replacement: ScriptBlock[];
  if (context.payload.providerMode === "fixture") {
    await delay(workerConfig().fixtureDelayMs, undefined, { signal: context.signal });
    replacement = slice.map((block) => ({ ...block, texto: `${block.texto} ${note}` }));
  } else {
    const prompt = [
      "Reescribe exclusivamente los bloques incluidos respetando sus IDs, el idioma y los hechos.",
      "Usa la indicación como pauta editorial. Devuelve solo JSON con un objeto bloques, una lista de {id,texto}. No ejecutes herramientas.",
      JSON.stringify({ bloques: slice, indicacion: note }),
    ].join("\n");
    replacement = normalizeBlocks(await codexJson(context.job.studioId, context.payload.adjustment, prompt, context.signal));
  }
  if (replacement.length !== wanted.size || replacement.some((block) => !wanted.has(block.id))) {
    throw new StageFailure("INVALID_REWRITE", "La corrección no coincide con los bloques solicitados.");
  }
  const replacements = new Map(replacement.map((block) => [block.id, block]));
  return blocks.map((block) => ({ ...block, ...replacements.get(block.id) }));
}
function speechContext(context: Context): SpeechContext {
  const local = spendingMode(context.project.config) === "local";
  const cached = asJsonObject(asJsonObject(context.project.config).direccion_elenco ?? {}).direccion;
  let automatic = hybridDirection.safeParse(cached ?? stepOutputs(context.project, "guion").direccion_hibrida ?? stepOutputs(context.project, "assets").direccion_hibrida).data;
  if (automatic && castOf(context).length) { try { assertCurrentCastDirection(context, automatic); } catch { automatic = undefined; } }
  const directions = Object.fromEntries((automatic?.escenas ?? []).map((scene, index) => [`B${String(index + 1).padStart(3, "0")}`, scene.voz]));
  if (automaticShort(context.project.config)) {
    const scripted = stepOutputs(context.project, "guion");
    const directed = cartoonDirection.safeParse(scripted.direccion_automatica).data;
    const blocks = z.array(z.object({ id: z.string(), texto: z.string() })).safeParse(scripted.bloques).data;
    if (directed && blocks) directed.escenas.forEach((scene, index) => {
      const block = blocks[index];
      if (block) directions[block.id] = automaticVoiceBeat(block.texto, scene);
    });
  }
  let slotSeconds: number | undefined = shortProfile(context.project.config) && SHORT_SCENE_SECONDS;
  const flexibleDuration = local || automaticShort(context.project.config);
  if (flexibleDuration) {
    const count = z.array(z.unknown()).safeParse(stepOutputs(context.project, "guion").bloques).data?.length ?? 1;
    slotSeconds = productionTarget(context.project.config).duracion_s / Math.max(1, count);
  }
  const custom = z.record(z.string(), voiceBeat).parse(stepParams(context.project, "voz").direccion_bloques ?? {});
  return {
    claim: context.claim, projectId: context.project.id, signal: context.signal, rate: context.payload.rateUsd,
    fixture: context.payload.providerMode === "fixture", voice: voiceOptions.parse(context.payload.effectiveVoice),
    local,
    ...(!local && asJsonObject(context.project.config).guion_verificable && { minimumSeconds: MIN_STORY_SECONDS }),
    update: context.update, flexibleDuration, slotSeconds,
    directions: { ...directions, ...custom },
  };
}
async function rerecord(context: Context): Promise<StageResult> {
  let blocks = await scriptBlocks(context);
  const current = stepOutputs(context.project, "voz");
  let metadata = current;
  if (!metadata.secciones) metadata = asJsonObject(JSON.parse((await projectBlob(context,
    stageArtifactPath(context.project, "voz", "audio_meta.json"))).toString("utf8")));
  const sections = z.array(sectionSchema).min(1).parse(metadata.secciones);
  const target = sections.find((section) => section.id === context.payload.section);
  if (!target) throw new StageFailure("UNKNOWN_SECTION", "No se encontró la sección de voz.");
  if (context.payload.note) blocks = await rewrite(context, blocks, target.bloques, context.payload.note);
  requireReviewedStory(context.project, blocks);
  const byId = new Map(blocks.map((block) => [block.id, block]));
  const selected = target.bloques.flatMap((id) => {
    const block = byId.get(id);
    if (!block) return [];
    return [block];
  });
  if (selected.length !== target.bloques.length) throw new StageFailure("STALE_VOICE", "El guion cambió desde la toma original.");
  const speech = speechContext(context);
  if (metadata.controles) speech.voice = voiceOptions.parse({ ...speech.voice, ...asJsonObject(metadata.controles) });
  await context.update(0.35, `Regrabando ${target.id}`);
  if (context.payload.note) for (const block of selected) if (speech.directions?.[block.id]) speech.directions[block.id] = { ...speech.directions[block.id], frases: [] };
  const replacement = await renderDirectedSection(target.id, selected, speech);
  const original = await projectBlob(context, fileString.safeParse(current.pista).data ?? stageArtifactPath(context.project, "voz", "narracion.wav"));
  const words = z.array(wordMark).parse(metadata.palabras ?? []);
  const parts: AudioPart[] = [];
  for (const section of sections) {
    if (section.id === target.id) {
      parts.push(replacement);
      continue;
    }
    if (section.archivo && section.marcas) {
      const path = stageArtifactPath(context.project, "voz", section.archivo.split("/").at(-1) ?? section.archivo);
      parts.push({ id: section.id, blocks: section.bloques, pcm: wavPcm(await projectBlob(context, path)),
        marks: section.marcas, estimated: section.estimadas ?? true, directed: Boolean(section.dirigida),
        playbackRate: section.ritmo_aplicado, originalSeconds: section.duracion_original });
      continue;
    }
    parts.push({ ...localPart(section.id, section.bloques, original, { start: section.t_in, end: section.t_out }, words, Boolean(section.estimadas)),
      directed: Boolean(section.dirigida), playbackRate: section.ritmo_aplicado, originalSeconds: section.duracion_original });
  }
  const result = await assembleVoice(blocks, parts, speech);
  if (context.payload.note) {
    result.scriptCorrection = asJsonObject({ bloques: blocks.map((block) => ({ id: block.id, texto: block.texto })) });
  }
  return result;
}
async function previewVoice(context: Context): Promise<StageResult> {
  const preview = context.payload.preview;
  let text = preview?.texto ?? "";
  if (!text) {
    const script = context.project.steps.find((step) => step.key === "guion");
    if (script?.activeNumber) text = (await scriptBlocks(context)).map((block) => block.texto).join(" ");
  }
  if (!text) text = "Esta es una muestra de la voz para escuchar el ritmo y la pronunciación.";
  const excerpt = words(text).slice(0, Math.ceil((preview?.segundos ?? 12) * 2.6)).join(" ");
  const blocks = [{ id: "B001", texto: excerpt }];
  const speech = speechContext(context);
  const sample = await renderSection("preview", blocks, speech);
  return assembleVoice(blocks, [sample], speech, true);
}
async function reviewAudio(context: Context): Promise<StageResult> {
  const voice = stepOutputs(context.project, "voz");
  let metadata = voice;
  if (!metadata.bloques) {
    const path = stageArtifactPath(context.project, "voz", "audio_meta.json");
    metadata = asJsonObject(JSON.parse((await projectBlob(context, path)).toString("utf8")));
  }
  const script = await scriptBlocks(context);
  const audioRows = z.array(z.object({ id: z.string(), texto: z.string().optional(), t_in: z.number().nullish(), t_out: z.number().nullish() })).parse(metadata.bloques ?? []);
  const map = new Map(audioRows.map((block) => [block.id, block]));
  const issues = [];
  for (const block of script) {
    const spoken = map.get(block.id);
    if (!spoken || spoken.t_in == null || spoken.t_out == null) issues.push({ bloque: block.id, tipo: "sin_marcas" });
    else if (spoken.texto && spoken.texto !== block.texto) issues.push({ bloque: block.id, tipo: "texto_distinto" });
  }
  if (spendingMode(context.project.config) === "local") {
    requireLocalTiming(metadata);
    if (issues.length) throw new StageFailure("EDITORIAL_TIMING_REQUIRED", "Regrabá el guion vigente.");
  }
  const audio = "narracion.wav";
  const meta = "audio_meta.json";
  const original = await projectArtifact(context, fileString.safeParse(voice.pista ?? metadata.pista).data ?? stageArtifactPath(context.project, "voz", audio));
  const outputs = { ...metadata, pista: audio, audio, archivo: audio, meta, guion: script, comentarios: issues, revisado: true,
    guion_revisado: "guion_revisado.json", informe: "comentarios.json", resumen: `Audio revisado · ${issues.length} observaciones` };
  return { outputs: asJsonObject(outputs), files: [
    { name: audio, checksum: original.checksum, bytes: original.bytes },
    await jsonDraft(meta, { ...metadata, pista: audio, audio, archivo: audio, meta }),
    await jsonDraft("guion_revisado.json", { guion: script }), await jsonDraft("comentarios.json", { comentarios: issues }),
  ], size: audioRows.length };
}
async function designVoice(context: Context): Promise<StageResult> {
  const language = context.payload.voiceLanguage ?? "es";
  let data: unknown = { idioma: language, descripcion: context.payload.note ?? "", velocidad: "normal" };
  if (context.payload.providerMode === "live") {
    data = await codexJson(context.job.studioId, context.payload.adjustment,
      "Resume el encargo de locución en JSON con idioma, descripcion y velocidad. No inventes un identificador de voz. Encargo: " +
      JSON.stringify({ idioma: language, descripcion: context.payload.note }), context.signal);
  } else {
    await delay(workerConfig().fixtureDelayMs, undefined, { signal: context.signal });
  }
  const details = voiceDesign.parse(data);
  return { outputs: asJsonObject({ ...details, voz: details.voz_id ?? null }), files: [], size: 1 };
}
export async function runStage(context: Context, step: VerticalStep): Promise<StageResult> {
  context.signal.throwIfAborted();
  const script = stepOutputs(context.project, "guion");
  const profile = asJsonObject(context.project.config).shorts;
  const explicitMode = Object.hasOwn(asJsonObject(profile ?? {}), "modalidad");
  const production = automaticShort(context.project.config) || explicitMode || Object.hasOwn(script, "produccion");
  const visualJob = ["cast-frame", "visual-proposal", "style-guide", "catalog-design", "moodboard"].includes(context.job.kind);
  if (production && (visualJob || ["voz", "revision_audio", "assets", "callouts", "render"].includes(step))) {
    if (!visualJob && ["voz", "revision_audio"].includes(step) && spendingMode(context.project.config) === "local") {
      if (step === "voz" && context.payload.providerMode === "live") throw new StageFailure("LOCAL_VOICE_PENDING", LOCAL_VOICE_PENDING);
      compileNarration({ idea: script.idea, produccion: script.produccion, guion: script.short_plan,
        direccion: script.direccion_automatica, voz_principal: script.voz_principal }, productionTarget(context.project.config));
    } else {
      requirePremiumProduction(script, context.project.config);
    }
    if (asJsonObject(context.project.config).guion_verificable) {
      requireReviewedStory(context.project, await scriptBlocks(context));
    }
  }
  if (context.job.kind === "cast-frame") return previewCastFrame(context);
  if (!automaticShort(context.project.config) && ((["voz", "revision_audio", "assets", "callouts", "render"] as string[]).includes(step) || context.job.kind === "rewrite")) normalizeShortMetadata(context);
  if (step === "voz" && !automaticShort(context.project.config) && !["preview", "voice-design"].includes(context.job.kind) && castOf(context).length) await resolveHybridDirection(context);
  if (context.job.kind === "visual-proposal") return proposeVisual(context);
  if (["style-guide", "catalog-design", "moodboard"].includes(context.job.kind)) return designVisual(context);
  if (step === "assets") return makeAssets(context);
  if (step === "callouts") return makeCallouts(context);
  if (step === "render") return renderVideo(context);
  if (context.job.kind === "preview") return previewVoice(context);
  if (context.job.kind === "voice-design") return designVoice(context);
  if (step === "ingesta") {
    const source = ingest(stepParams(context.project, "ingesta"), context.payload.title);
    return { outputs: source.outputs, files: [
      await jsonDraft("ingesta.json", { ...source.outputs, transcript: source.transcript }),
      await jsonDraft("transcript.json", { palabras: source.outputs.palabras, intervenciones: source.transcript.length,
        fuente: "escrito", idioma: source.source.idioma, transcript: source.transcript }),
      await draftArtifact("material.txt", Buffer.from(`${source.transcript.map((paragraph) => paragraph.texto).join("\n\n")}\n`)),
    ], size: source.outputs.palabras };
  }
  if (step === "brief") {
    const material = asJsonObject(stepOutputs(context.project, "ingesta").metadatos ?? {});
    const brief = calculateBrief(stepParams(context.project, "brief"), material);
    if (automaticShort(context.project.config)) return {
      outputs: { brief, brief_fichero: "brief.json", idioma_salida: brief.idioma_salida,
        duracion_objetivo_s: brief.duracion_objetivo_s, resumen: "Dirección libre según la idea; la duración se ajusta al audio completo." },
      files: [await jsonDraft("brief.json", brief), await draftArtifact("brief.txt", Buffer.from([
        `Idioma: ${brief.idioma_salida}`, `Duración creativa objetivo: ${brief.duracion_objetivo_s} s`,
        "Codex decide elenco, escenas, cortes y actuación. La voz se mide antes del montaje.", "", brief.instrucciones,
      ].join("\n")))], size: brief.presupuesto_palabras,
    };
    return { outputs: { brief, brief_fichero: "brief.json", idioma_salida: brief.idioma_salida,
      duracion_objetivo_s: brief.duracion_objetivo_s, presupuesto_palabras: brief.presupuesto_palabras,
      palabras_minimo: brief.palabras_minimo, palabras_maximo: brief.palabras_maximo, bloques_previstos: brief.bloques_estimados,
      avisos: brief.avisos, resumen: `Guion de ${brief.presupuesto_palabras} palabras` },
    files: [await jsonDraft("brief.json", brief), await draftArtifact("brief.txt", Buffer.from([
      `Idioma: ${brief.idioma_salida}`, `Duración objetivo: ${brief.duracion_objetivo_s} s`,
      `Guion: ${brief.palabras_minimo} a ${brief.palabras_maximo} palabras (objetivo ${brief.presupuesto_palabras})`,
      `Bloques estimados: ${brief.bloques_estimados}`, "", brief.instrucciones, "", ...brief.avisos,
    ].join("\n")))], size: brief.presupuesto_palabras };
  }
  if (step === "guion" && context.job.kind === "rewrite") {
    const original = await scriptBlocks(context);
    const revised = await rewrite(context, original, context.payload.blocks ?? [], context.payload.note ?? "");
    const result = await saveScript(revised, stepOutputs(context.project, "brief"), shortProfile(context.project.config) ? stepOutputs(context.project, "guion") : undefined);
    result.scriptCorrection = asJsonObject({ bloques: revised.map((block) => ({ id: block.id, texto: block.texto })) });
    return result;
  }
  if (step === "guion") return makeScript(context);
  if (step === "voz" && context.job.kind === "rerecord") return rerecord(context);
  if (step === "voz") return synthesizeBlocks(await scriptBlocks(context), speechContext(context));
  return reviewAudio(context);
}
