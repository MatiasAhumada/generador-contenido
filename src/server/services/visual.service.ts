import { randomUUID } from "node:crypto";
import axios from "axios";
import { z } from "zod";
import { adjustment, createJobInput, requestKey } from "@/server/domain/job";
import { asJsonObject, jsonObjectSchema, type JsonObject } from "@/server/domain/json";
import { pipelineSignatures } from "@/server/domain/pipeline";
import { MOODBOARD_AXES, moodboardAxis } from "@/server/domain/moodboard";
import { presetIdSchema } from "@/server/domain/project-input";
import { projectFileUrl, publicProjectJson, signedProjectSteps } from "@/server/domain/project-view";
import { cards, directions, graphicPalette, graphicsOptions, imageModels, referenceIds, renderOptions, soundtrack, unitFor, unitsOf, visualProposal } from "@/server/domain/visual";
import { ApiError } from "@/server/errors/api-error";
import { StageFailure } from "@/server/errors/job-errors";
import { conflict, notFound } from "@/server/http/route";
import { stepParams } from "@/server/pipeline/context";
import { draftArtifact, draftImageArtifact } from "@/server/pipeline/artifacts";
import { removeRecoveryBlob } from "@/server/storage/media";
import { layerSvg } from "@/server/pipeline/compositor";
import { optimizeImage } from "@/server/pipeline/images";
import { composeScenes, loadScenes, projectFormat, sourceAudio, storedScenes } from "@/server/pipeline/visual-plan";
import type { ProjectDetails } from "@/server/repository/project.repository";
import { attachVisualFiles, editProjectConfig, proposalJob, updateVisualParams, visualProject } from "@/server/repository/visual.repository";
import { cleanupRemoteMediaCopies } from "@/server/repository/media.repository";
import { approveMoodboardForProject, moodboardForProject } from "@/server/repository/moodboard.repository";
import { putImage, type ImageProject } from "@/server/storage/r2";
import { providerKey } from "@/server/services/provider.service";
import { providerMode } from "@/server/config/worker";
import { enqueueJob } from "./job.service";

const visualNote = z.object({ id: z.uuid(), t: z.number().min(0).max(7200), texto: z.string().trim().min(1).max(6000),
  plano: presetIdSchema.nullable(), imagenes: referenceIds, regenerado: z.boolean().default(false), fecha: z.string() });
const noteInput = visualNote.pick({ t: true, texto: true, plano: true, imagenes: true, regenerado: true }).partial();
const notes = z.array(visualNote).max(400);
const maxAttachment = 10 * 1024 * 1024;
const maxRequest = 25 * 1024 * 1024;
const maxSoundBytes = 10 * 1024 * 1024;
const mountNote = z.string().max(10_000);
const transitionCatalog = [{ id: "corte", nombre: "Corte" }, { id: "fundido", nombre: "Fundido" },
  { id: "negro", nombre: "Fundido a negro" }, { id: "flash-through-white", nombre: "Destello blanco" },
  { id: "wipe-left", nombre: "Barrido lateral" }, { id: "circle-open", nombre: "Iris" }, { id: "zoom-in", nombre: "Zoom de entrada" }];
const sceneId = z.string().regex(/^S\d{3}$/);

export function unitEdits(previous: unknown, edits: Record<string, JsonObject>) {
  const units = new Map(Object.entries(unitsOf(previous)));
  for (const [id, patch] of Object.entries(edits)) {
    sceneId.parse(id);
    const key = units.has(`escena:${id}`) && !units.has(id) ? `escena:${id}` : id;
    units.set(key, { ...units.get(key), ...patch });
  }
  return Object.fromEntries(units);
}

function unitPlan(assets: JsonObject, field: "direccion" | "redactor" | "cartelas") {
  const plan = jsonObjectSchema.safeParse(assets[field]).data ?? {};
  const attribute = field === "cartelas" ? "cartela" : field;
  for (const [key, unit] of Object.entries(unitsOf(assets.unidades))) {
    if (!Object.hasOwn(unit, attribute)) continue;
    const id = key.replace(/^escena:/, "");
    if (unit[attribute]) plan[id] = unit[attribute];
    else delete plan[id];
  }
  return plan;
}

function expose(project: ProjectDetails, value: unknown) {
  return publicProjectJson(value, project.publicId, new Set(project.files.map((file) => file.path)));
}

function filePaths(project: ProjectDetails, selected: string[], media: RegExp) {
  const known = new Set(project.files.map((file) => file.path));
  return selected.map((path) => {
    let local = path;
    const prefix = `/a/${encodeURIComponent(project.publicId)}/`;
    if (path.startsWith(prefix)) {
      try { local = path.slice(prefix.length).split("/").map(decodeURIComponent).join("/"); }
      catch { throw new ApiError(400, "INVALID_MEDIA", "La referencia no es válida."); }
    }
    if (!known.has(local) || !media.test(local)) notFound();
    return local;
  });
}

function imagePaths(project: ProjectDetails, values: string[]) {
  return filePaths(project, values, /\.(?:avif|webp|png|jpe?g)$/i);
}

async function sceneData(project: ProjectDetails) {
  try { return await composeScenes(project); }
  catch (error) {
    if (error instanceof StageFailure && ["MISSING_SCENES", "VISUAL_AUDIO_REQUIRED"].includes(error.code)) conflict(error.message);
    throw error;
  }
}

export async function readVisual(studioId: string, pid: string, resource: string, query: URLSearchParams) {
  const project = await visualProject(studioId, pid);
  const assets = stepParams(project, "assets");
  const graphics = stepParams(project, "callouts");
  const render = stepParams(project, "render");
  const scenes = await loadScenes(project);
  const signatures = pipelineSignatures(signedProjectSteps(project.steps));
  if (resource === "previsualizacion") {
    const audio = await sourceAudioForPreview(project);
    const size = renderOptions(render);
    const landscape = projectFormat(project) === "horizontal";
    return expose(project, { audio: audio.pista, duracion: audio.duracion, formato: projectFormat(project),
      resolucion: [size.ancho ?? (landscape ? 1920 : 1080), size.alto ?? (landscape ? 1080 : 1920)],
      musica: size.sonido.musica ?? null, efectos: size.sonido.efectos,
      escenas: (await sceneData(project)).map((scene) => ({ ...scene, narracion: scene.texto, duracion: scene.t_out - scene.t_in,
        subtitulos: scene.subtitulos.map((caption) => ({ ...caption, lineas: [caption.texto],
          desde: caption.t_in - scene.t_in, hasta: caption.t_out - scene.t_in })) })) });
  }
  if (resource === "estilo") {
    const selected = referenceIds.safeParse(assets.referencias).data ?? [];
    const available = project.files.map((file) => file.path).filter((path) => /\.(?:avif|webp|png|jpe?g)$/i.test(path) && !path.startsWith("pasos/assets/"));
    return expose(project, { referencias: selected, seleccion: selected, disponibles: available,
      guia: assets.guia ?? "", modelos: imageModels });
  }
  if (resource === "assets/hechos") return expose(project, { planos: scenes.filter((scene) => scene.imagen || scene.cartela), escenas: scenes,
    total: scenes.length, obsoletos: signatures.staleUnits("assets") });
  if (resource === "catalogo") return { catalogo: assets.catalogo ?? {} };
  if (resource === "moodboard") return moodboardForProject(studioId, project, referenceIds.safeParse(assets.referencias).data ?? []);
  if (resource === "direccion") return { plan: unitPlan(assets, "direccion"), planos: scenes.map((scene) => scene.id) };
  if (resource === "redactor") return { plan: unitPlan(assets, "redactor") };
  if (resource === "conservacion") return { unidades: signatures.units("assets"), obsoletas: signatures.staleUnits("assets"),
    plan: scenes.map((scene) => ({ plano: scene.id, conservar: !signatures.staleUnits("assets").includes(scene.id) })) };
  if (resource === "cartelas") return { plan: unitPlan(assets, "cartelas"), plantillas: [{ id: "titulo", nombre: "Título y subtítulo" }] };
  if (resource === "callouts/diseno" || resource === "callouts/plan") return { ...graphicsOptions.parse(graphics), diseno: "delta", sets: ["delta"] };
  if (resource === "transiciones") return { catalogo: transitionCatalog, transiciones: transitionCatalog, activa: graphics.transicion ?? "corte" };
  if (resource === "sonido") return expose(project, renderOptions(render).sonido);
  if (resource === "sonido/arco") return { tramos: scenes.map((scene) => ({ desde: scene.t_in, hasta: scene.t_out, duracion: scene.t_out - scene.t_in })) };
  if (resource === "montaje/notas") return { nota: asJsonObject(project.config).montaje_nota ?? "" };
  if (resource === "repaso") return expose(project, { notas: notes.parse(asJsonObject(project.config).repaso ?? []), cortes: scenes.map((scene) => ({ id: scene.id, t_in: scene.t_in, t_out: scene.t_out })) });
  if (resource === "callouts/vista" || resource === "cartelas/vista") {
    const id = presetIdSchema.parse(query.get("plano"));
    const scene = (await sceneData(project)).find((candidate) => candidate.id === id) ?? notFound();
    if (resource === "cartelas/vista" && !scene.cartela) notFound();
    return new Response(layerSvg(scene, graphicsOptions.parse(graphics), resource === "cartelas/vista"), {
      headers: { "Content-Type": "image/svg+xml; charset=utf-8", "Cache-Control": "private, no-store", "Content-Security-Policy": "default-src 'none'; sandbox" },
    });
  }
  notFound();
}

async function sourceAudioForPreview(project: ProjectDetails) {
  try { return await sourceAudio(project); }
  catch (error) {
    if (error instanceof StageFailure) conflict(error.message);
    throw error;
  }
}

export async function saveVisual(studioId: string, pid: string, resource: string, input: JsonObject) {
  if (resource === "estilo/seleccion") {
    const project = await visualProject(studioId, pid);
    const references = imagePaths(project, referenceIds.parse(input.referencias ?? []));
    const moodboard = await moodboardForProject(studioId, project, references);
    return updateVisualParams(studioId, pid, "assets", () => ({
      referencias: references, moodboardRevision: moodboard.revision,
      ...(Object.hasOwn(input, "guia") && { guia: z.string().max(10_000).parse(input.guia) }),
    }));
  }
  if (resource === "catalogo") return updateVisualParams(studioId, pid, "assets", () => ({ catalogo: jsonObjectSchema.parse(input.catalogo ?? {}) }));
  if (resource === "direccion" || resource === "redactor") {
    const plan = directions.parse(input.plan ?? {});
    const result = await updateVisualParams(studioId, pid, "assets", (previous) => ({ unidades: unitEdits(previous.unidades,
      Object.fromEntries(Object.entries(plan).map(([id, text]) => [id, { [resource]: text, conservar: false }]))) }));
    return { ok: true, plan: unitPlan(result, resource) };
  }
  if (resource === "cartelas") {
    const plan = z.record(presetIdSchema, cards.valueType.nullable()).parse(input.plan ?? {});
    const result = await updateVisualParams(studioId, pid, "assets", (previous) => ({ unidades: unitEdits(previous.unidades,
      Object.fromEntries(Object.entries(plan).map(([id, cartela]) => [id, { cartela, conservar: false }]))) }));
    return { plan: unitPlan(result, "cartelas") };
  }
  if (resource === "callouts/plan" || resource === "transiciones") {
    return updateVisualParams(studioId, pid, "callouts", (previous) => {
      const patch = jsonObjectSchema.parse(input.paleta ?? {});
      const palette = graphicPalette.parse({ ...graphicsOptions.safeParse(previous).data?.paleta, ...patch });
      return asJsonObject(graphicsOptions.parse({ ...previous, ...input, paleta: palette }));
    });
  }
  if (resource === "sonido") {
    return updateVisualParams(studioId, pid, "render", (previous, project) => {
      const old = renderOptions(previous).sonido;
      const sound = soundtrack.parse({ ...old, ...input });
      const mediaType = /\.(?:mp3|wav|m4a|ogg|flac)$/i;
      if (sound.musica) sound.musica = filePaths(project, [sound.musica], mediaType)[0];
      for (const effect of sound.efectos) effect.archivo = filePaths(project, [effect.archivo], mediaType)[0];
      for (const source of sound.fuentes) source.archivo = filePaths(project, [source.archivo], mediaType)[0];
      return { sonido: asJsonObject(JSON.parse(JSON.stringify(sound))) };
    });
  }
  if (resource === "montaje/notas") return editProjectConfig(studioId, pid, (config) => {
    const nota = mountNote.parse(input.nota ?? "");
    config.montaje_nota = nota;
    return { nota };
  });
  notFound();
}

export function noteMutation(studioId: string, pid: string, input: JsonObject, id?: string, remove = false) {
  return editProjectConfig(studioId, pid, (config, project) => {
    const all = notes.parse(config.repaso ?? []);
    if (id && !all.some((note) => note.id === id)) notFound();
    if (remove && id) {
      config.repaso = all.filter((note) => note.id !== id);
      return { borrada: id };
    }
    const patch = noteInput.parse(input);
    const previous = all.find((note) => note.id === id);
    if (!previous && all.length >= 400) conflict("El proyecto llegó al límite de notas.");
    if (patch.imagenes) patch.imagenes = imagePaths(project, patch.imagenes);
    const t = patch.t ?? previous?.t ?? 0;
    const parsed = storedScenes(project);
    const scene = parsed.success && parsed.data.find((item) => item.t_in <= t && item.t_out > t);
    const note = visualNote.parse({ id: randomUUID(), fecha: new Date().toISOString(), t, plano: scene ? scene.id : null,
      imagenes: [], ...previous, ...patch });
    config.repaso = previous ? all.map((item) => item.id === id ? note : item) : [...all, note];
    return { nota: expose(project, note) };
  });
}

export async function enqueueVisual(studioId: string, pid: string, resource: string, input: JsonObject, key: string | null) {
  const idempotencyKey = requestKey.optional().parse(key ?? undefined);
  const payload = { proyecto: pid, tipo: "pipeline", opciones: { selected: ["render"] } };
  if (resource === "montaje") return enqueueJob(studioId, createJobInput.parse({ ...payload, opciones: {
    ...payload.opciones, overrides: { render: input.params ?? {} },
  } }), idempotencyKey);
  const proposals: Record<string, string> = { "direccion/proponer": "direccion", "redactor/proponer": "redactor", "cartelas/plan": "cartelas", "conservacion/analizar": "conservacion" };
  if (Object.hasOwn(proposals, resource)) {
    const kind = visualProposal.parse(proposals[resource]);
    const project = await visualProject(studioId, pid);
    if (kind !== "conservacion" && !project.steps.find((step) => step.key === "voz")?.activeNumber) conflict("Generá la voz antes de preparar el plan visual.");
    const model = adjustment.parse(input._ajuste_cli ?? input);
    return enqueueJob(studioId, createJobInput.parse({ ...payload, tipo: "visual-proposal", opciones: {
      visual: { tipo: kind }, adjustment: model, note: input.peticion,
    } }), idempotencyKey);
  }
  if (resource === "estilo/guia" || resource === "catalogo/proponer" || resource === "moodboard" || resource === "escenarios") {
    const types: Record<string, string> = { "estilo/guia": "style-guide", "catalogo/proponer": "catalog-design", "moodboard": "moodboard", "escenarios": "catalog-design" };
    const project = await visualProject(studioId, pid);
    if (resource === "moodboard") {
      const assets = stepParams(project, "assets");
      const references = imagePaths(project, referenceIds.parse(input.referencias ?? assets.referencias ?? []));
      if (references.length < 3) conflict("Un moodboard necesita al menos tres referencias reales.");
      const guide = z.string().trim().min(1).max(10_000).parse(input.guia ?? assets.guia ?? "");
      input.referencias = references;
      input.guia = guide;
      input.ejes = [...new Set(z.array(moodboardAxis).min(1).max(MOODBOARD_AXES.length).parse(input.ejes ?? MOODBOARD_AXES.map((entry) => entry.id)))];
      input.peticiones = z.partialRecord(moodboardAxis, z.string().trim().max(3000)).parse(input.peticiones ?? {});
    } else if (input.referencias) input.referencias = imagePaths(project, referenceIds.parse(input.referencias));
    return enqueueJob(studioId, createJobInput.parse({ ...payload, tipo: types[resource], opciones: { visual: input, note: input.peticion } }), idempotencyKey);
  }
  if (resource === "repaso/aplicar") {
    const project = await visualProject(studioId, pid);
    const grouped = new Map<string, { text: string[]; images: Set<string> }>();
    const ids: string[] = [];
    for (const note of notes.parse(asJsonObject(project.config).repaso ?? [])) {
      if (!note.plano || note.regenerado) continue;
      ids.push(note.id);
      const unit = grouped.get(note.plano) ?? { text: [], images: new Set<string>() };
      unit.text.push(note.texto);
      for (const image of note.imagenes) unit.images.add(image);
      grouped.set(note.plano, unit);
    }
    if (!grouped.size) conflict("No hay notas pendientes asociadas a un plano.");
    const previous = stepParams(project, "assets");
    const edits = Object.fromEntries(Array.from(grouped, ([id, changes]) => [id, {
      direccion: changes.text.join("\n").slice(0, 3000), referencias: [...changes.images].slice(0, 14), conservar: false,
    }]));
    return enqueueJob(studioId, createJobInput.parse({ ...payload, opciones: { selected: input.sin_montar ? ["assets"] : ["render"],
      units: [...grouped.keys()], overrides: { assets: { unidades: unitEdits(previous.unidades, edits) } },
      visual: { appliedNotes: ids } } }), idempotencyKey);
  }
  notFound();
}

export async function retainScenes(studioId: string, pid: string, input: unknown) {
  const plan = z.object({ conservar: z.array(sceneId).default([]), rehacer: z.array(sceneId).default([]) }).parse(input);
  const retained = new Set(plan.conservar);
  if (plan.rehacer.some((id) => retained.has(id))) throw new ApiError(400, "SCENE_SELECTION", "Un plano no puede conservarse y rehacerse a la vez.");
  const patch = await updateVisualParams(studioId, pid, "assets", (previous, project) => {
    const known = storedScenes(project);
    if (!known.success || [...plan.conservar, ...plan.rehacer].some((id) => !known.data.some((scene) => scene.id === id))) notFound();
    const edits = Object.fromEntries([...plan.conservar.map((id) => [id, { conservar: true }]),
      ...plan.rehacer.map((id) => [id, { conservar: false, intento: randomUUID() }])]);
    return { unidades: unitEdits(previous.unidades, edits) };
  });
  return { ok: true, aplicado: plan, conservar: plan.conservar.filter((id) => unitFor(unitsOf(patch.unidades), id).conservar) };
}

export async function approveMoodboard(studioId: string, pid: string, input: JsonObject) {
  const id = z.uuid().optional().parse(input.trabajo_id);
  if (id) {
    const proposal = await proposalJob(studioId, pid, "moodboard", id);
    if (!proposal || !proposal.result) notFound();
    const project = await visualProject(studioId, pid);
    const assets = stepParams(project, "assets");
    const current = await moodboardForProject(studioId, project, referenceIds.safeParse(assets.referencias).data ?? []);
    if (asJsonObject(proposal.result).clave !== current.clave) conflict("Las referencias del estilo cambiaron desde esa propuesta.");
  }
  const axes = z.array(moodboardAxis).min(1).max(MOODBOARD_AXES.length).optional().parse(input.ejes);
  return approveMoodboardForProject(studioId, pid, axes);
}

export async function readVisualForm(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) throw new ApiError(400, "INVALID_BODY", "Adjuntá un archivo.");
  const pieces: Uint8Array[] = [];
  let size = 0;
  try {
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      size += part.value.byteLength;
      if (size > maxRequest) {
        await reader.cancel();
        throw new ApiError(413, "BODY_TOO_LARGE", "Los adjuntos superan el límite de la solicitud.");
      }
      pieces.push(part.value);
    }
  } finally {
    reader.releaseLock();
  }
  const headers = new Headers({ "Content-Type": request.headers.get("content-type") ?? "" });
  try { return await new Response(new Uint8Array(Buffer.concat(pieces)), { headers }).formData(); }
  catch { throw new ApiError(400, "INVALID_ATTACHMENT", "La carga de archivos no es válida."); }
}

const catalogProvider = z.enum(["jamendo", "freesound"]);
const catalogIdentifier = z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/);
const catalogResult = z.object({ proveedor: catalogProvider, id: catalogIdentifier, titulo: z.string().max(200),
  artista: z.string().max(200), duracion: z.number().nonnegative(), licencia: z.string().max(500),
  origen: z.url(), previsualizacion: z.url().nullable() });

type CatalogProvider = "jamendo" | "freesound";
type CatalogResult = { proveedor: CatalogProvider; id: string; titulo: string; artista: string; duracion: number;
  licencia: string; origen: string; previsualizacion: string | null };

function fixtureSound(provider: CatalogProvider, id: string): CatalogResult | null {
  const rows: CatalogResult[] = [
    { proveedor: "jamendo", id: "fixture-ambient-01", titulo: "Ambiente de fixture", artista: "Delta Fixture",
      duracion: 45, licencia: "CC BY-NC 4.0", origen: "https://www.jamendo.com/track/fixture-ambient-01", previsualizacion: null },
    { proveedor: "freesound", id: "fixture-effect-01", titulo: "Pulso breve de fixture", artista: "Delta Fixture",
      duracion: 2, licencia: "CC0", origen: "https://freesound.org/s/fixture-effect-01", previsualizacion: null },
  ];
  return rows.find((row) => row.proveedor === provider && row.id === id) ?? null;
}

function waveFixture(): Buffer {
  const frames = 22_050;
  const data = Buffer.alloc(44 + frames * 2);
  data.write("RIFF", 0, "ascii");
  data.writeUInt32LE(data.byteLength - 8, 4);
  data.write("WAVEfmt ", 8, "ascii");
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20);
  data.writeUInt16LE(1, 22);
  data.writeUInt32LE(44_100, 24);
  data.writeUInt32LE(88_200, 28);
  data.writeUInt16LE(2, 32);
  data.writeUInt16LE(16, 34);
  data.write("data", 36, "ascii");
  data.writeUInt32LE(frames * 2, 40);
  return data;
}

export async function searchSoundCatalog(studioId: string, pid: string, input: { proveedor: unknown; consulta: unknown }, signal: AbortSignal) {
  await visualProject(studioId, pid);
  const provider = catalogProvider.parse(input.proveedor);
  const query = z.string().trim().min(2).max(120).parse(input.consulta);
  if (providerMode() === "fixture") {
    const results = provider === "jamendo" ? [fixtureSound("jamendo", "fixture-ambient-01")] : [fixtureSound("freesound", "fixture-effect-01")];
    return { proveedor: provider, resultados: results.filter((result) => result !== null && result.titulo.toLowerCase().includes(query.toLowerCase())) };
  }
  const key = await providerKey(studioId, provider);
  if (!key) throw new ApiError(409, "PROVIDER_KEY_REQUIRED", `Configurá la clave de ${provider} para buscar audio.`);
  try {
    if (provider === "jamendo") {
      const response = await axios.get("https://api.jamendo.com/v3.0/tracks/", { params: {
        client_id: key, format: "json", limit: 15, search: query, audioformat: "mp31", audiodlformat: "mp32",
      }, maxRedirects: 0, timeout: 12_000, maxContentLength: 1_000_000, signal });
      const rows = z.object({ results: z.array(z.record(z.string(), z.unknown())) }).parse(response.data).results;
      return { proveedor: provider, resultados: rows.flatMap((row) => {
        const id = catalogIdentifier.safeParse(row.id).data;
        const title = z.string().max(200).safeParse(row.name).data;
        if (!id || !title) return [];
        return [catalogResult.parse({ proveedor: provider, id, titulo: title,
          artista: z.string().max(200).safeParse(row.artist_name).data ?? "",
          duracion: z.number().nonnegative().safeParse(row.duration).data ?? 0,
          licencia: z.string().max(500).safeParse(row.license_ccurl).data ?? "Licencia indicada en Jamendo",
          origen: z.url().parse(row.shareurl), previsualizacion: z.url().nullable().safeParse(row.audio).data ?? null })];
      }) };
    }
    const response = await axios.get("https://freesound.org/apiv2/search/", { params: {
      query, page_size: 15, fields: "id,name,username,duration,license,url,previews",
    }, headers: { Authorization: `Token ${key}` }, maxRedirects: 0, timeout: 12_000, maxContentLength: 1_000_000, signal });
    const rows = z.object({ results: z.array(z.record(z.string(), z.unknown())) }).parse(response.data).results;
    return { proveedor: provider, resultados: rows.flatMap((row) => {
      const id = catalogIdentifier.safeParse(row.id).data;
      const title = z.string().max(200).safeParse(row.name).data;
      if (!id || !title) return [];
      const previews = z.record(z.string(), z.unknown()).safeParse(row.previews).data ?? {};
      return [catalogResult.parse({ proveedor: provider, id, titulo: title,
        artista: z.string().max(200).safeParse(row.username).data ?? "",
        duracion: z.number().nonnegative().safeParse(row.duration).data ?? 0,
        licencia: z.string().max(500).safeParse(row.license).data ?? "Licencia indicada en Freesound",
        origen: z.url().parse(row.url), previsualizacion: z.url().nullable().safeParse(previews["preview-hq-mp3"]).data ?? null })];
    }) };
  } catch {
    signal.throwIfAborted();
    throw new ApiError(502, "SOUND_CATALOG_UNAVAILABLE", "No se pudo consultar el catálogo de audio.");
  }
}

export async function importSoundCatalog(studioId: string, pid: string, input: unknown, signal: AbortSignal) {
  const project = await visualProject(studioId, pid);
  const selection = z.object({ proveedor: catalogProvider, id: catalogIdentifier }).parse(input);
  const provider = selection.proveedor;
  const id = selection.id;
  let track = fixtureSound(provider, id);
  let bytes = waveFixture();
  let extension = "wav";
  if (providerMode() !== "fixture") {
    const key = await providerKey(studioId, provider);
    if (!key) throw new ApiError(409, "PROVIDER_KEY_REQUIRED", `Configurá la clave de ${provider} para descargar audio.`);
    if (provider === "jamendo") {
      const response = await axios.get("https://api.jamendo.com/v3.0/tracks/", { params: {
        client_id: key, format: "json", id, limit: 1, audioformat: "mp31", audiodlformat: "mp32",
      }, maxRedirects: 0, timeout: 12_000, maxContentLength: 1_000_000, signal });
      const row = z.object({ results: z.array(z.record(z.string(), z.unknown())).min(1).max(1) }).parse(response.data).results[0];
      if (row.audiodownload_allowed !== true) throw new ApiError(409, "SOUND_LICENSE_UNAVAILABLE", "Jamendo no permite descargar este tema.");
      const url = z.url().parse(row.audiodownload ?? row.audio);
      if (new URL(url).protocol !== "https:" || !/(?:^|\.)jamendo\.com$/i.test(new URL(url).hostname)) {
        throw new ApiError(502, "SOUND_CATALOG_UNAVAILABLE", "Jamendo devolvió un enlace de audio no válido.");
      }
      const audio = await axios.get<ArrayBuffer>(url, { responseType: "arraybuffer", maxRedirects: 3, timeout: 25_000,
        maxContentLength: maxSoundBytes, signal, beforeRedirect: (options) => {
          if (!/(?:^|\.)jamendo\.com$/i.test(options.hostname ?? "")) throw new Error("Untrusted Jamendo redirect");
        } });
      bytes = Buffer.from(audio.data);
      track = catalogResult.parse({ proveedor: provider, id, titulo: row.name, artista: row.artist_name,
        duracion: row.duration, licencia: row.license_ccurl ?? "Licencia indicada en Jamendo",
        origen: row.shareurl, previsualizacion: row.audio ?? null });
      extension = "mp3";
    } else {
      const response = await axios.get(`https://freesound.org/apiv2/sounds/${encodeURIComponent(id)}/`, {
        headers: { Authorization: `Token ${key}` }, maxRedirects: 0, timeout: 12_000, maxContentLength: 1_000_000, signal,
      });
      const row = z.record(z.string(), z.unknown()).parse(response.data);
      const previews = z.record(z.string(), z.unknown()).parse(row.previews);
      const url = z.url().parse(previews["preview-hq-mp3"]);
      if (new URL(url).protocol !== "https:" || new URL(url).hostname !== "cdn.freesound.org") {
        throw new ApiError(502, "SOUND_CATALOG_UNAVAILABLE", "Freesound devolvió un enlace de audio no válido.");
      }
      const audio = await axios.get<ArrayBuffer>(url, { responseType: "arraybuffer", maxRedirects: 0,
        timeout: 25_000, maxContentLength: maxSoundBytes, signal });
      bytes = Buffer.from(audio.data);
      track = catalogResult.parse({ proveedor: provider, id, titulo: row.name, artista: row.username,
        duracion: row.duration, licencia: row.license, origen: row.url, previsualizacion: url });
      extension = "mp3";
    }
  }
  if (!track) throw new ApiError(404, "SOUND_NOT_FOUND", "El audio ya no aparece en el catálogo.");
  if (!bytes.length || bytes.byteLength > maxSoundBytes) throw new ApiError(413, "SOUND_TOO_LARGE", "El audio supera el tamaño permitido.");
  const name = `${provider}-${id}.${extension}`;
  const path = `sonido/catalogo/${name}`;
  if (!project.files.some((file) => file.path === path)) {
    const draft = await draftArtifact(name, bytes);
    await attachVisualFiles(studioId, pid, "sonido/catalogo", [draft]);
  }
  return { archivo: path, url: projectFileUrl(pid, path), ficha: { proveedor: track.proveedor, id: track.id,
    titulo: track.titulo, artista: track.artista, licencia: track.licencia,
    atribucion: `${track.titulo} — ${track.artista} (${track.licencia})`, origen: track.origen, archivo: path } };
}

export async function stageVisualImage(studioId: string, bytes: Buffer, signal: AbortSignal, project?: ImageProject) {
  if (!bytes.length || bytes.length > maxAttachment || !isRaster(bytes)) throw new ApiError(400, "INVALID_IMAGE", "Adjuntá una imagen PNG, JPEG, WebP o AVIF de hasta 10 MiB.");
  const image = await optimizeImage(bytes).catch(() => null);
  if (!image) throw new ApiError(400, "INVALID_IMAGE", "El archivo no contiene una imagen compatible.");
  try {
    const draft = await draftImageArtifact(`${randomUUID()}.webp`, image);
    const remote = await putImage(studioId, draft.checksum, image, signal, project);
    await removeRecoveryBlob(draft.checksum);
    return { ...draft, remoteKey: remote?.key, remoteBucket: remote?.bucket };
  } catch (error) {
    if (error instanceof StageFailure) throw new ApiError(503, error.code, error.message);
    throw error;
  }
}

function isRaster(bytes: Buffer) {
  const prefix = bytes.subarray(0, 12);
  const signature = prefix.toString("hex");
  return signature.startsWith("89504e470d0a1a0a") || signature.startsWith("ffd8ff") ||
    (prefix.subarray(0, 4).toString("ascii") === "RIFF" && prefix.subarray(8).toString("ascii") === "WEBP") ||
    (prefix.subarray(4, 8).toString("ascii") === "ftyp" && /^avi[fs]$/.test(prefix.subarray(8).toString("ascii")));
}

export async function uploadVisual(request: Request, studioId: string, pid: string, folder: string, uploadType: "image" | "audio" = "image") {
  const project = await visualProject(studioId, pid);
  const form = await readVisualForm(request);
  const selected = [...form.values()].filter((entry): entry is File => entry instanceof File);
  if (!selected.length || selected.length > 8 || selected.some((file) => !file.size || file.size > maxAttachment)) {
    throw new ApiError(400, "INVALID_ATTACHMENT", "Adjuntá entre uno y ocho archivos de hasta 10 MiB cada uno.");
  }
  const staged = [];
  for (const file of selected) {
    const bytes = Buffer.from(await file.arrayBuffer());
    if (uploadType === "audio") {
      const ext = /\.(mp3|wav|m4a|ogg|flac)$/i.exec(file.name)?.[1].toLowerCase();
      const valid = bytes.subarray(0, 4).toString("ascii") === "RIFF" || bytes.subarray(0, 4).toString("ascii") === "OggS" ||
        bytes.subarray(0, 4).toString("ascii") === "fLaC" || bytes.subarray(0, 3).toString("ascii") === "ID3" ||
        bytes.subarray(4, 8).toString("ascii") === "ftyp" || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0);
      if (!ext || !valid) throw new ApiError(400, "INVALID_AUDIO", "El archivo de audio no es compatible.");
      staged.push(await draftArtifact(`${randomUUID()}.${ext}`, bytes));
      continue;
    }
    if (!/^image\/(?:png|jpeg|webp|avif)$/i.test(file.type)) throw new ApiError(400, "INVALID_IMAGE", "La imagen debe ser PNG, JPEG, AVIF o WebP.");
    staged.push(await stageVisualImage(studioId, bytes, request.signal, { id: project.id, name: project.publicId }));
  }
  const paths = await attachVisualFiles(studioId, pid, folder, staged);
  await cleanupRemoteMediaCopies(staged.filter((file) => file.remoteKey).map((file) => file.checksum));
  return { archivos: paths.map((path) => ({ ruta: path, url: projectFileUrl(pid, path), nombre: path.split("/").at(-1) })) };
}
