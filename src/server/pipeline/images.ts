import sharp from "sharp";
import { z } from "zod";
import type { ArtifactDraft, StageResult } from "@/server/domain/job";
import { asJsonObject } from "@/server/domain/json";
import { imageOptions, referenceIds, unitFor, unitsOf, visualFeedback } from "@/server/domain/visual";
import { ProviderRejected, StageFailure } from "@/server/errors/job-errors";
import { generateImage } from "@/server/providers/openrouter";
import { codexJson } from "@/server/providers/codex";
import { completedReceipt, finishCostOperation, rejectOperation, reserveCostOperation } from "@/server/repository/accounting.repository";
import { readBlob } from "@/server/storage/media";
import { putImage } from "@/server/storage/r2";
import { draftArtifact, jsonDraft } from "./artifacts";
import { projectArtifact, projectBlob, stepOutputs, stepParams, type StageContext } from "./context";
import { loadScenes, planScenes, projectFormat, visualHash } from "./visual-plan";

const MAX_PIXELS = 32_000_000;
const imageReceipt = z.object({ checksum: z.string().regex(/^[0-9a-f]{64}$/), bytes: z.string().regex(/^\d+$/) });
const guideSchema = z.object({ guia: z.string().trim().min(1).max(10_000) });
const catalogSchema = z.object({ personajes: z.array(z.string()).max(20), escenarios: z.array(z.string()).max(20), tono: z.string().max(1200) });
const promptSchema = z.string().trim().min(1).max(3000);
const boards = z.array(promptSchema).min(1).max(6);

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

async function generateShot(context: StageContext, name: string, unit: string, hash: string, prompt: string,
  options: ReturnType<typeof imageOptions>, getReferences: () => Promise<Buffer[]>): Promise<ArtifactDraft> {
  const fixture = context.payload.providerMode === "fixture";
  const aspect = projectFormat(context.project) === "horizontal" ? "16:9" : "9:16";
  const operation = `image:${hash}`;
  const studio = context.claim.studioId;
  const remembered = imageReceipt.safeParse(await completedReceipt(context.project.id, operation));
  let data: Buffer;
  let saved: ArtifactDraft;
  if (remembered.success) {
    data = await readBlob(remembered.data.checksum);
    saved = { name, checksum: remembered.data.checksum, bytes: BigInt(remembered.data.bytes) };
  } else {
    const refs = await getReferences();
    const rate = context.payload.imageRate ?? options.unitPrice;
    await reserveCostOperation(context.claim, operation, rate, fixture);
    let cost: string | undefined;
    try {
      let raw = fixtureImage(hash, aspect);
      if (!fixture) {
        const result = await generateImage({ studio, prompt, aspect, options, references: refs, signal: context.signal });
        raw = result.bytes;
        cost = result.cost;
      }
      data = await optimizeImage(raw);
      saved = await draftArtifact(name, data);
    } catch (error) {
      if (error instanceof ProviderRejected) await rejectOperation(context.claim, operation);
      throw error;
    }
    await finishCostOperation(context.claim, operation, { provider: "openrouter", step: "assets", unit,
      model: options.modelo_openrouter, simulated: fixture, characters: 0, amount: cost,
      receipt: { checksum: saved.checksum, bytes: saved.bytes.toString() } });
  }
  const remoteKey = await putImage(studio, saved.checksum, data, context.signal);
  return { ...saved, remoteKey };
}

export async function makeAssets(context: StageContext): Promise<StageResult> {
  const params = stepParams(context.project, "assets");
  const options = imageOptions(params);
  const units = unitsOf(params.unidades);
  const references = await Promise.all(options.referencias.map((path) => projectArtifact(context, path)));
  if (references.length > options.model.referencias) throw new StageFailure("OPENROUTER_REFERENCES", "El modelo elegido admite menos referencias.");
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
  const loadReferences = async (id: string) => {
    const aggregate = [...new Set([...options.referencias, ...(perUnit.get(id) ?? [])])];
    if (aggregate.length > options.model.referencias) throw new StageFailure("OPENROUTER_REFERENCES", "El plano tiene más referencias que las admitidas por el modelo.");
    const result = [];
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
    if (!chosen.has(scene.id) && old?.huella !== scene.huella) {
      stale.add(scene.id);
      if (old?.imagen) scene.imagen = old.imagen;
      if (old?.checksum) scene.checksum = old.checksum;
      continue;
    }
    if (scene.cartela) continue;
    const name = `${scene.id}.webp`;
    let image: ArtifactDraft;
    if (old?.imagen && (old.huella === scene.huella || unitFor(units, scene.id).conservar === true)) {
      const artifact = await projectArtifact(context, old.imagen);
      image = { name, checksum: artifact.checksum, bytes: artifact.bytes, remoteKey: artifact.remoteKey ?? undefined,
        projectPath: old.imagen };
    } else {
      await context.update((index + 0.25) / plan.length, `Preparando la imagen de ${scene.id}`);
      const prompt = [options.guia, options.instrucciones, "Ilustra la escena sin subtítulos ni marcas comerciales.", scene.texto, scene.direccion,
        JSON.stringify(options.catalogo), ...visualFeedback(params.feedback), ...visualFeedback(unitFor(units, scene.id).feedback)]
        .filter(Boolean).join("\n").slice(0, 25_000);
      image = await generateShot(context, name, scene.id, scene.huella, prompt, options, () => loadReferences(scene.id));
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
    const prompts = boards.parse(opts.peticiones ?? ["Paleta y luz", "Personajes y composición", "Ambientes y textura"]);
    const files = [];
    for (const [index, prompt] of prompts.entries()) {
      const unit = `moodboard-${index + 1}`;
      const hash = visualHash({ unit, prompt, style: options.guia, model: options.modelo_openrouter, resolution: options.resolution, fixture,
        format: projectFormat(context.project) });
      await context.update(index / prompts.length, `Preparando lámina ${index + 1}`);
      files.push(await generateShot(context, `${unit}.webp`, unit, hash, `${options.guia}\n${prompt}`, options, async () => []));
    }
    return { outputs: { laminas: files.map((file) => file.name), estado: "propuesto", resumen: `${files.length} láminas` }, files, size: files.length };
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
