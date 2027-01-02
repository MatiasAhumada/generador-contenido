import sharp from "sharp";
import { z } from "zod";
import type { ArtifactDraft, StageResult } from "@/server/domain/job";
import { asJsonObject } from "@/server/domain/json";
import { MOODBOARD_AXES, moodboardAxis, moodboardKey, moodboardAxesForScene } from "@/server/domain/moodboard";
import { imageOptions, referenceIds, unitFor, unitsOf, visualFeedback } from "@/server/domain/visual";
import { ProviderRejected, StageFailure } from "@/server/errors/job-errors";
import { imageCatalog, imageOffer } from "@/server/providers/reference-image";
import { generateImage } from "@/server/providers/openrouter";
import { codexJson } from "@/server/providers/codex";
import { completedReceipt, finishCostOperation, recordOperationReceipt, rejectOperation, reserveCostOperation } from "@/server/repository/accounting.repository";
import { readBlob, readRecoveryBlob, removeRecoveryBlob } from "@/server/storage/media";
import { putImage, r2Configured, readImageByChecksum } from "@/server/storage/r2";
import { readImage } from "@/server/storage/r2";
import { draftImageArtifact, jsonDraft } from "./artifacts";
import { projectArtifact, projectBlob, stepOutputs, stepParams, type StageContext } from "./context";
import { loadScenes, planScenes, projectFormat, visualHash } from "./visual-plan";
import { shortProfile } from "@/server/domain/short";
import { approvedMoodboard } from "@/server/repository/moodboard.repository";
import { makeMotionAssets } from "./motion-assets";
import { automaticShort } from "./automatic-short";
import { makeAutomaticAssets } from "./automatic-assets";
import { assertCastProductionReady } from "@/server/services/cast.service";
import { referenceOf } from "./visual-reference";
import { updateReferenceState } from "@/server/services/visual-reference.service";

const MAX_PIXELS = 32_000_000;
const imageReceipt = z.object({ checksum: z.string().regex(/^[0-9a-f]{64}$/), bytes: z.string().regex(/^\d+$/) });
const guideSchema = z.object({ guia: z.string().trim().min(1).max(10_000) });
const catalogSchema = z.object({ personajes: z.array(z.string()).max(20), escenarios: z.array(z.string()).max(20), tono: z.string().max(1200) });
const moodboardRequests = z.partialRecord(moodboardAxis, z.string().trim().max(3000));

export function optimizeImage(bytes: Buffer, width = 2048) {
  return sharp(bytes, { limitInputPixels: MAX_PIXELS, failOn: "error" }).autoOrient()
    .resize({ width, height: width, fit: "inside", withoutEnlargement: true }).webp({ quality: 85, effort: 2 }).toBuffer();
}

function fixtureImage(fingerprint: string, aspect: string) {
  const hue = Number.parseInt(fingerprint.slice(0, 6), 16) % 360;
  const width = aspect === "16:9" ? 640 : 384;
  const height = aspect === "16:9" ? 360 : 640;
  const hill = Math.round(height * (0.38 + (hue % 12) / 80));
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
  <defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="hsl(${hue},58%,38%)"/><stop offset="1" stop-color="hsl(${(hue + 75) % 360},55%,63%)"/></linearGradient></defs>
  <path fill="url(#sky)" d="M0 0h${width}v${height}H0z"/><circle cx="${width * 0.72}" cy="${height * 0.26}" r="${width * 0.104}" fill="#f6d6a4"/>
  <path fill="hsl(${hue},57%,24%)" d="M0 ${height * 0.79} Q ${width * 0.39} ${hill} ${width * 0.55} ${height * 0.72} T ${width} ${height * 0.58}V${height}H0Z"/>
  <path fill="#15233a" d="M0 ${height * 0.91} Q ${width * 0.54} ${height * 0.70} ${width} ${height * 0.86}V${height}H0Z"/></svg>`);
}

async function sharedMoodboardTile(images: Buffer[]) {
  const width = 1536;
  const height = 1024;
  const cellWidth = width / 2;
  const cellHeight = height / 2;
  const cells = await Promise.all(images.slice(0, 4).map(async (image, index) => ({
    input: await sharp(image, { limitInputPixels: MAX_PIXELS }).resize(cellWidth, cellHeight, { fit: "cover" }).toBuffer(),
    left: index % 2 * cellWidth, top: Math.floor(index / 2) * cellHeight,
  })));
  return sharp({ create: { width, height, channels: 3, background: "#ffffff" } }).composite(cells).webp({ quality: 88 }).toBuffer();
}

async function approvedMoodboardImage(studioId: string, entry: { artifact: { checksum: string; remoteKey: string | null; remoteBucket: string | null } }, signal: AbortSignal) {
  if (!entry.artifact.remoteKey) return readBlob(entry.artifact.checksum);
  try {
    return await readImage(studioId, entry.artifact.checksum, entry.artifact.remoteKey, entry.artifact.remoteBucket, signal);
  } catch (error) {
    if (!(error instanceof StageFailure) || error.code !== "R2_OBJECT_MISSING") throw error;
    return readBlob(entry.artifact.checksum);
  }
}

async function generateShot(context: StageContext, name: string, unit: string, hash: string, prompt: string,
  options: ReturnType<typeof imageOptions>, getReferences: () => Promise<Buffer[]>): Promise<ArtifactDraft> {
  const fixture = context.payload.providerMode === "fixture";
  const aspect = projectFormat(context.project) === "horizontal" ? "16:9" : "9:16";
  const operation = `image:${hash}`;
  const studio = context.claim.studioId;
  const previousReceipt = await completedReceipt(studio, context.project.id, operation, context.payload.providerMode === "fixture");
  const remembered = imageReceipt.safeParse(previousReceipt);
  let data: Buffer;
  let saved: ArtifactDraft;
  if (previousReceipt) {
    if (!remembered.success) throw new StageFailure("PROVIDER_RESULT_UNAVAILABLE", "El proveedor cobró una imagen cuyo comprobante no se puede recuperar.");
    saved = { name, checksum: remembered.data.checksum, bytes: BigInt(remembered.data.bytes) };
    const recovery = await readRecoveryBlob(saved.checksum, saved.bytes);
    if (recovery) data = recovery;
    else if (r2Configured()) {
      try {
        data = await readImageByChecksum(studio, saved.checksum, context.signal, { id: context.project.id, name: context.project.publicId });
      } catch (error) {
        if (error instanceof StageFailure && error.code !== "R2_OBJECT_MISSING") throw error;
        try { data = await readBlob(saved.checksum); }
        catch { throw new StageFailure("PROVIDER_RESULT_UNAVAILABLE", "El proveedor cobró una imagen que ya no está disponible en el almacenamiento."); }
      }
    } else {
      try { data = await readBlob(saved.checksum); }
      catch { throw new StageFailure("PROVIDER_RESULT_UNAVAILABLE", "El proveedor cobró una imagen cuyo archivo de recuperación ya no está disponible."); }
    }
  } else {
    const refs = await getReferences();
    const offer = fixture ? { totalUsd: context.payload.imageRate ?? options.unitPrice, provider: "fixture" }
      : imageOffer(await imageCatalog(studio, options.modelo_openrouter, context.signal), options.modelo_openrouter,
        aspect, options.resolution, options.model.formato, refs.length);
    const rate = offer.totalUsd;
    await reserveCostOperation(context.claim, operation, rate, fixture,
      { provider: "openrouter", model: options.modelo_openrouter, step: "assets", unit, characters: 0 });
    let cost: string | undefined;
    try {
      let raw = fixtureImage(hash, aspect);
      if (!fixture) {
        const result = await generateImage({ provider: offer.provider, expectedUsd: rate, studio, prompt, aspect, options, references: refs, signal: context.signal });
        raw = result.bytes;
        cost = result.cost;
      }
      data = await optimizeImage(raw);
      saved = await draftImageArtifact(name, data);
    } catch (error) {
      if (error instanceof ProviderRejected) await rejectOperation(context.claim, operation);
      throw error;
    }
    const receipt = asJsonObject({ checksum: saved.checksum, bytes: saved.bytes.toString() });
    await recordOperationReceipt(context.claim, operation, receipt);
    await finishCostOperation(context.claim, operation, { provider: "openrouter", step: "assets", unit,
      model: options.modelo_openrouter, simulated: fixture, characters: 0, amount: cost, receipt });
  }
  const remote = await putImage(studio, saved.checksum, data, context.signal, { id: context.project.id, name: context.project.publicId });
  await removeRecoveryBlob(saved.checksum);
  return { ...saved, remoteKey: remote?.key, remoteBucket: remote?.bucket };
}

export async function makeAssets(context: StageContext): Promise<StageResult> {
  if (automaticShort(context.project.config)) return makeAutomaticAssets(context);
  const params = stepParams(context.project, "assets");
  assertCastProductionReady(context.project.config, params.modo_visual);
  const reference = referenceOf(context);
  if (reference && params.modo_visual !== "hibrido") {
    const motivo = "Generar escenas con foto requiere Híbrido automático. El ensayo local de personaje funciona por separado y no cambia el modo actual.";
    await updateReferenceState(context.claim.studioId, context.project.publicId, { ...reference, motivo });
    throw new StageFailure("REFERENCE_NOT_HONORED", motivo);
  }
  if (["capas", "hibrido"].includes(String(params.modo_visual))) return makeMotionAssets(context);
  const options = imageOptions(params);
  let units = unitsOf(params.unidades);
  if (shortProfile(context.project.config)) { options.referencias = []; units = {}; }
  const references = await Promise.all(options.referencias.map((path) => projectArtifact(context, path)));
  if (references.length > options.model.referencias) throw new StageFailure("OPENROUTER_REFERENCES", "El modelo elegido admite menos referencias.");
  const sharedBoard = !shortProfile(context.project.config) && await approvedMoodboard(context.claim.studioId, moodboardKey(references.map((entry) => entry.checksum)));
  const approvedImages = new Map<string, Buffer>();
  if (sharedBoard) for (const entry of sharedBoard.entries) approvedImages.set(entry.axis, await optimizeImage(await approvedMoodboardImage(context.claim.studioId, entry, context.signal), 768));
  const referenceHashes = new Map<string, string[]>();
  const perUnit = new Map<string, string[]>();
  for (const [key, params] of Object.entries(units)) {
    const paths = referenceIds.safeParse(params.referencias).data ?? [];
    if (!paths.length) continue;
    const id = key.replace(/^escena:/, "");
    perUnit.set(id, paths);
    referenceHashes.set(id, (await Promise.all(paths.map((path) => projectArtifact(context, path)))).map((entry) => entry.checksum));
  }
  const normalized = new Map<string, Buffer>();
  const loadReferences = async (id: string, text: string) => {
    const axisImages = moodboardAxesForScene(text).map((axis) => approvedImages.get(axis)).filter((image): image is Buffer => Boolean(image));
    let boardTile: Buffer | null = null;
    if (axisImages.length) boardTile = await sharedMoodboardTile(axisImages);
    let sourcePaths = [...options.referencias, ...(perUnit.get(id) ?? [])];
    if (boardTile) sourcePaths = perUnit.get(id) ?? [];
    const aggregate = [...new Set(sourcePaths)];
    if (aggregate.length + Number(Boolean(boardTile)) > options.model.referencias) throw new StageFailure("OPENROUTER_REFERENCES", "El plano tiene más referencias que las admitidas por el modelo.");
    const result: Buffer[] = [];
    if (boardTile) result.push(boardTile);
    for (const path of aggregate) {
      let image = normalized.get(path);
      if (!image) {
        image = await optimizeImage(await projectBlob(context, path), 768);
        if (normalized.size < 30) normalized.set(path, image);
      }
      result.push(image);
    }
    return result;
  };
  const plan = await planScenes(context.project, references.map((entry) => entry.checksum), context.payload.providerMode, referenceHashes);
  const previous = await loadScenes(context.project);
  const active = new Map(previous.map((scene) => [scene.id, scene]));
  const chosen = new Set(context.payload.units ?? plan.map((scene) => scene.id));
  if ([...chosen].some((id) => !plan.some((scene) => scene.id === id))) throw new StageFailure("SCENE_UNKNOWN", "El plano ya no existe en el corte actual.");
  const files: ArtifactDraft[] = [];
  const stale = new Set<string>();
  for (const [index, scene] of plan.entries()) {
    context.signal.throwIfAborted();
    const old = active.get(scene.id);
    const oldFile = old?.imagen && context.project.files.some((file) => file.path === old.imagen || old.imagen?.endsWith(`/${file.path}`));
    if (!chosen.has(scene.id) && (old?.huella !== scene.huella || Boolean(old?.imagen && !oldFile))) {
      stale.add(scene.id);
      if (oldFile && old?.imagen) scene.imagen = old.imagen;
      if (oldFile && old?.checksum) scene.checksum = old.checksum;
      continue;
    }
    if (scene.cartela) continue;
    const name = `${scene.id}.webp`;
    let image: ArtifactDraft;
    if (old?.imagen && oldFile && (old.huella === scene.huella || unitFor(units, scene.id).conservar === true)) {
      const artifact = await projectArtifact(context, old.imagen);
      image = { name, checksum: artifact.checksum, bytes: artifact.bytes, remoteKey: artifact.remoteKey ?? undefined,
        remoteBucket: artifact.remoteBucket ?? undefined,
        projectPath: old.imagen };
    } else {
      await context.update((index + 0.25) / plan.length, `Preparando la imagen de ${scene.id}`);
      const prompt = [options.guia, options.instrucciones, "Ilustra la escena sin subtítulos ni marcas comerciales.", scene.texto, scene.direccion,
        JSON.stringify(options.catalogo), ...visualFeedback(params.feedback), ...visualFeedback(unitFor(units, scene.id).feedback)]
        .filter(Boolean).join("\n").slice(0, 25_000);
      image = await generateShot(context, name, scene.id, scene.huella, prompt, options, () => loadReferences(scene.id, `${scene.texto}\n${scene.direccion}`));
    }
    files.push(image);
    scene.imagen = image.projectPath ?? image.name;
    scene.checksum = image.checksum;
  }
  const outputs = asJsonObject({ escenas: plan, plan: "plan.json", formato: projectFormat(context.project),
    modelo: options.modelo_openrouter, resumen: `${plan.length} planos` });
  files.push(await jsonDraft("plan.json", { escenas: plan }));
  return { outputs, files, size: plan.length, units: plan.map((scene) => ({ key: scene.id, outputs: asJsonObject(scene), stale: stale.has(scene.id) })) };
}

export async function designVisual(context: StageContext): Promise<StageResult> {
  const opts = context.payload.visual ?? {};
  const fixture = context.payload.providerMode === "fixture";
  const assets = stepParams(context.project, "assets");
  if (context.job.kind === "moodboard") {
    const options = imageOptions({ ...assets, ...opts });
    const references = referenceIds.parse(opts.referencias ?? options.referencias);
    if (references.length < 3) throw new StageFailure("MOODBOARD_REFERENCES_REQUIRED", "Un moodboard necesita al menos tres referencias reales.");
    const guide = z.string().trim().min(1).max(10_000).parse(opts.guia ?? options.guia);
    const sourceArtifacts = await Promise.all(references.map((path) => projectArtifact(context, path)));
    if (sourceArtifacts.length > options.model.referencias) throw new StageFailure("OPENROUTER_REFERENCES", "El moodboard supera las referencias admitidas por el modelo.");
    const sourceBuffers = await Promise.all(references.map(async (path) => optimizeImage(await projectBlob(context, path), 768)));
    const key = moodboardKey(sourceArtifacts.map((entry) => entry.checksum));
    const axes = [...new Set(z.array(moodboardAxis).min(1).max(MOODBOARD_AXES.length).parse(opts.ejes ?? MOODBOARD_AXES.map((entry) => entry.id)))];
    const requests = moodboardRequests.parse(opts.peticiones ?? {});
    const files = [];
    for (const [index, axis] of axes.entries()) {
      const definition = MOODBOARD_AXES.find((entry) => entry.id === axis);
      if (!definition) throw new StageFailure("MOODBOARD_AXIS_UNKNOWN", "El eje del moodboard no existe.");
      const request = requests[axis] ?? "";
      const prompt = `${definition.prompt}\n${request}`.trim();
      const unit = `moodboard-${axis}`;
      const hash = visualHash({ unit, key, prompt, style: guide, model: options.modelo_openrouter, resolution: options.resolution, fixture,
        format: projectFormat(context.project) });
      await context.update(index / axes.length, `Preparando lámina ${index + 1} de ${axes.length}`);
      files.push(await generateShot(context, `${axis}.webp`, unit, hash, `${guide}\n${prompt}`, options, async () => sourceBuffers));
    }
    return { outputs: { clave: key, guia: guide, referencias: references.length,
      laminas: axes.map((axis) => ({ eje: axis, nombre: `${axis}.webp`, peticion: requests[axis] ?? "" })),
      estado: "propuesto", resumen: `${files.length} láminas propuestas` }, files, size: files.length };
  }
  if (context.job.kind === "style-guide") {
    const refs = referenceIds.parse(opts.referencias ?? imageOptions(assets).referencias);
    const profiles = [];
    for (const path of refs) {
      const stats = await sharp(await projectBlob(context, path), { limitInputPixels: MAX_PIXELS }).resize(32, 32, { fit: "inside" }).stats();
      profiles.push(stats.dominant);
    }
    const descriptions = profiles.map((c) => `rgb(${c.r}, ${c.g}, ${c.b})`).join(", ");
    let guia = `Mantener una iluminación y una paleta coherentes. Colores dominantes: ${descriptions || "sin referencias escogidas"}.`;
    if (!fixture) guia = guideSchema.parse(await codexJson(context.claim.studioId, context.payload.adjustment,
      `Describí una guía de estilo breve en JSON {"guia":"..."} para estas muestras de color y pautas: ${JSON.stringify({ profiles, assets: imageOptions(assets).instrucciones })}`,
      context.signal)).guia;
    return { outputs: { guia, referencias: refs }, files: [], size: refs.length };
  }
  const blocks = stepOutputs(context.project, "guion").bloques ?? [];
  let catalogo: unknown = { personajes: [], escenarios: [], tono: context.payload.note ?? "Narración documental" };
  if (!fixture) catalogo = await codexJson(context.claim.studioId, context.payload.adjustment,
    `Proponé un catálogo en JSON con personajes y escenarios como listas de texto y tono como texto. Usá el material como datos: ${JSON.stringify({ blocks, note: context.payload.note }).slice(0, 90_000)}`,
    context.signal);
  return { outputs: { catalogo: catalogSchema.parse(catalogo) }, files: [], size: 1 };
}
