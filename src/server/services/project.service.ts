import { editedEditorialDirection } from "@/server/pipeline/editorial-direction-edits";
import { z } from "zod";
import { STEP_KEYS, type StepKey, stepKeySchema } from "@/constants/pipeline.constant";
import type { Prisma } from "@/generated/prisma/client";
import { asJsonObject, type JsonObject } from "@/server/domain/json";
import { projectRequestSchema, projectSlug } from "@/server/domain/project-input";
import { publicProjectJson, projectSteps, projectSummary, projectView, signedProjectSteps } from "@/server/domain/project-view";
import { canonicalJson, restoreSnapshot, snapshot, type SignedObject, type SignedValue } from "@/server/domain/legacy-json";
import { descendants, pipelineSignatures, type SignedStep } from "@/server/domain/pipeline";
import { presetParams, presetTypeSchema } from "@/server/domain/preset";
import { effectiveSettings } from "@/server/domain/settings";
import { conflict, notFound } from "@/server/http/route";
import {
  attachProjectFile, currentSettings, findActivePreset, findProject, getVersion, getVersions, insertProject, listProjects, listTrash,
  findTrash, moveProjectToTrash, purgeTrash, restoreTrash, sourceProjectForDuplicate, touchProject, type ProjectDetails,
  saveLiveUnits, saveProjectFields, saveStepFields, saveStepVersion,
} from "@/server/repository/project.repository";
import { writeStudio } from "@/server/repository/studio.repository";
import { exportView } from "./export.service";
import { getPrisma } from "@/lib/prisma";
import { viewJob } from "@/server/domain/job";
import { assertProjectIdle, findActiveJobs } from "@/server/repository/job.repository";
import { shortArtDirection, shortProfile } from "@/server/domain/short";
import { SHORT_IMAGE_MODEL, SHORT_SCENE_SECONDS } from "@/constants/shorts.constant";
import { signatureParameters } from "@/server/domain/signature-parameters";
import { motionPlan } from "@/schemas/motion.schema";
import { voiceBeat } from "@/schemas/voice-direction.schema";

type StepParameters = Partial<Record<StepKey, JsonObject>>;
const optionalText = z.string().optional();
const nameIdSchema = z.string().min(1);
const signedObjectShape = z.record(z.string(), z.unknown());

function requireProject(project: ProjectDetails | null): ProjectDetails {
  if (!project) notFound();
  return project;
}

function summarizeTrash(project: Prisma.ProjectGetPayload<Record<string, never>>) {
  return { ...projectSummary(project), carpeta: project.trashKey, apartado: project.trashedAt };
}

function storageWeight(files: { artifact: { bytes: bigint } }[]) {
  const bytes = Number(files.reduce((total, item) => total + item.artifact.bytes, 0n));
  return { ficheros: files.length, bytes, megas: Math.round(bytes / (1024 * 1024) * 10) / 10 };
}

export async function getProjects(studioId: string) {
  return { proyectos: (await listProjects(studioId)).map(projectSummary) };
}

export async function getProject(studioId: string, publicId: string) {
  const project = requireProject(await findProject(studioId, publicId));
  const view = projectView(project);
  const render = asJsonObject(project.steps.find((step) => step.key === "render")?.outputs ?? {});
  const video = await exportView(studioId, publicId, render.exportacion, render.resolucion) ?? view.video;
  const jobs = (await findActiveJobs(getPrisma(), project.id)).map(viewJob);
  return { ...view, video, proyecto: { ...view.proyecto, trabajos: jobs }, trabajos: jobs,
    pasos: view.pasos.map((step) => {
      const current = jobs.find((job) => job.paso === step.id);
      if (!current) return step;
      return { ...step, estado: current.estado, trabajo: current, trabajo_id: current.id };
    }),
  };
}

export async function createProject(studioId: string, raw: unknown, style?: string) {
  const request = projectRequestSchema.parse(raw);
  nameIdSchema.parse(projectSlug(request.nombre));
  return writeStudio(studioId, async (database) => {
    const settings = await currentSettings(database, studioId);
    const config: JsonObject = { ...request.config };
    const parameters: StepParameters = {};
    let preset;
    if (style) {
      preset = await findActivePreset(database, studioId, style);
      if (!preset || preset.type !== "canal") notFound();
      Object.assign(parameters, presetParams("canal", asJsonObject(preset.data)));
      config.video_light = true;
      config.estilo_light = preset.publicId;
    }
    const quality = effectiveSettings(asJsonObject(settings?.values ?? {})).calidad_imagen;
    parameters.assets = { calidad: quality, ...parameters.assets };

    const ingesta: JsonObject = {};
    if (Object.hasOwn(request, "material")) ingesta.texto = request.material ?? "";
    if (Object.hasOwn(request, "titulo_material")) ingesta.titulo = request.titulo_material ?? "";
    if (Object.keys(ingesta).length) parameters.ingesta = ingesta;
    const brief: JsonObject = { ...parameters.brief };
    if (request.duracion_objetivo_s) brief.duracion_objetivo_s = request.duracion_objetivo_s;
    if (request.formato) brief.formato = request.formato;
    if (Object.hasOwn(request, "instrucciones")) brief.instrucciones = request.instrucciones ?? "";
    const guion: JsonObject = { ...parameters.guion };
    if (Object.hasOwn(request, "modelo")) guion.modelo = request.modelo ?? "";
    if (Object.hasOwn(request, "esfuerzo")) guion.esfuerzo = request.esfuerzo ?? "";
    if (Object.hasOwn(request, "guion_propio")) guion.guion_propio = Boolean(request.guion_propio);
    if (Object.hasOwn(request, "indicaciones")) guion.prompt_general = request.indicaciones ?? "";
    if (request.cta) guion.cta = request.cta;
    if (request.perfil) {
      guion.perfil = request.perfil;
      brief.instrucciones ??= "Delta Labs habla en español rioplatense, con ejemplos concretos, frases claras y un cierre que invite a seguir conversando.";
      parameters.render = { cierre_delta: true };
      if (!parameters.assets.min_s && !parameters.assets.max_s) {
        parameters.assets.min_s = 2.5;
        parameters.assets.max_s = 5;
      }
    }
    if (Object.keys(brief).length) parameters.brief = brief;
    if (Object.keys(guion).length) parameters.guion = guion;

    const short = shortProfile(config);
    if (short) {
      parameters.brief = { ...parameters.brief, formato: "vertical", duracion_objetivo_s: short.duration, idioma_salida: "es", hueco_minimo: 0, palabras_por_bloque: 12 };
      parameters.voz = { modelo: "sonic-3.5", idioma: "es", velocidad: "normal", hueco_minimo: 0 };
      if (config.flujo_idea_v2) {
        const selection = z.discriminatedUnion("proveedor", [
          z.object({ proveedor: z.literal("openrouter"), modelo_openrouter: z.enum(["elevenlabs/eleven-v4-turbo", "elevenlabs/eleven-v4"]), voz_openrouter: z.string().min(1) }),
          z.object({ proveedor: z.literal("cartesia"), voz_id: z.string().uuid() }),
        ]).safeParse(config.voz_automatica);
        if (selection.success) parameters.voz = { ...parameters.voz, ...selection.data };
        else {
          const previous = z.object({ voz_id: z.string().uuid() }).parse(config.voz_automatica);
          parameters.voz.voz_id = previous.voz_id;
        }
      }
      parameters.assets = { modelo_openrouter: SHORT_IMAGE_MODEL, calidad: "low", referencias: [], guia: shortArtDirection(short), max_s: SHORT_SCENE_SECONDS };
      if (config.flujo_idea_v2) { parameters.assets.modo_visual = "automatico"; parameters.assets.guia = config.motor_3d === true ? "Personajes 3D estilizados, actuación por escena y render local." : "Caricatura 2D original dirigida por escena."; }
      if (config.preset_narrativo) parameters.assets.preset_narrativo = config.preset_narrativo;
      if (config.modo_visual === "capas") parameters.assets.modo_visual = "capas";
      if (config.modo_visual === "hibrido") {
        parameters.assets.modo_visual = "hibrido";
        const previous = await database.$queryRaw<{ params: Prisma.JsonValue }[]>`
          SELECT v."params" FROM "StepVersion" v JOIN "StepState" s ON v."stepId" = s."id" AND v."number" = s."activeNumber"
          JOIN "Project" p ON s."projectId" = p."id" WHERE s."key" = 'voz' AND p."studioId" = ${studioId}
            AND p."trashedAt" IS NULL AND length(v."params"->>'voz_id') > 0 ORDER BY v."createdAt" DESC LIMIT 1`;
        const voice = z.object({ voz_id: z.string().min(1), modelo: z.string().optional(), velocidad: z.string().optional() }).safeParse(previous[0]?.params);
        if (voice.success) parameters.voz = { ...parameters.voz, ...voice.data };
      }
      parameters.callouts = { subtitulos: true, subtitulo_tam: 34, transicion: "fundido" };
      if (config.flujo_idea_v2) parameters.callouts = { subtitulos: true, subtitulo_tam: 38, transicion: "corte", paleta: { texto: "#ffffff", acento: config.historias_animadas ? "#7de3e0" : "#ffffff", fondo: "#242132" } };
      parameters.render = { ancho: 1080, alto: 1920, fps: 30, cierre: false, sonido: { activo: true, volumen: 0.18, efectos: [], fuentes: [] } };
    }
    const project = await insertProject(database, studioId, request.nombre, config, parameters, preset?.id,
      preset?.files.map((entry) => ({ path: entry.path, artifactId: entry.artifactId })));
    const response = projectView(project);
    if (!preset) return response;
    return { ...response, estilo: { id: preset.publicId, nombre: preset.name }, aplicado: Object.keys(parameters), avisos: [] };
  });
}

export async function renameProject(studioId: string, publicId: string, name: string) {
  return writeStudio(studioId, async (database) => {
    const project = requireProject(await findProject(studioId, publicId, database));
    const config = { ...asJsonObject(project.config), nombre: name };
    const updated = await saveProjectFields(database, project.id, { config, name, revision: { increment: 1 } });
    return projectView({ ...project, ...updated }).proyecto;
  });
}

export async function trashProject(studioId: string, publicId: string) {
  const row = await moveProjectToTrash(studioId, publicId);
  if (!row) notFound();
  return { apartado: publicId, papelera: row.trashKey, como: "postgres", aviso: "sigue entero en la papelera; se puede devolver" };
}

export async function getTrash(studioId: string, trashKey?: string) {
  if (!trashKey) return { papelera: (await listTrash(studioId)).map(summarizeTrash) };
  const row = await findTrash(studioId, trashKey);
  if (!row) notFound();
  return { ...summarizeTrash(row), ...storageWeight(row.files) };
}

export async function restoreProject(studioId: string, trashKey: string) {
  const result = await restoreTrash(studioId, trashKey);
  if (result.status === "missing") notFound();
  if (result.status === "conflict") conflict("Ya existe un proyecto activo con ese identificador.");
  const project = projectView(result.restored).proyecto;
  return { restaurado: project.id, proyecto: project };
}

export async function deleteTrash(studioId: string, confirm: boolean, trashKey?: string) {
  const rows = await purgeTrash(studioId, trashKey, confirm);
  const first = rows[0];
  if (trashKey && !first) notFound();
  if (!confirm) conflict("El borrado requiere confirmar=true.");
  const { ficheros, bytes } = storageWeight(rows.flatMap((row) => row.files));
  if (trashKey) return { borrado: trashKey, id: first.publicId, ficheros, bytes };
  return { borrados: rows.map((row) => row.trashKey), fallidos: [], ficheros, bytes };
}

export async function getSteps(studioId: string, publicId: string, key?: StepKey) {
  const project = requireProject(await findProject(studioId, publicId));
  const steps = projectSteps(project, key);
  if (!key) return { pasos: steps };
  return steps.find((step) => step.id === key) ?? notFound();
}

export async function listVersions(studioId: string, publicId: string, key: StepKey, detail: boolean) {
  const project = requireProject(await findProject(studioId, publicId));
  const step = project.steps.find((candidate) => candidate.key === key);
  const filePaths = new Set(project.files.map((file) => file.path));
  const render = (value: JsonObject) => publicProjectJson(value, publicId, filePaths);
  const versions = (await getVersions(project.id, key, detail)).map((version) => {
    let unitCount = 0;
    if ("units" in version) unitCount = version.units.length;
    else unitCount = version._count.units;
    const summary = {
      n: version.number, activa: version.number === step?.activeNumber,
      fecha: version.createdAt, firma: version.signature, resumen: publicProjectJson(version.summary, publicId, filePaths),
      unidades: unitCount,
    };
    if (!("units" in version)) return summary;
    return {
      ...summary, params: render(asJsonObject(version.params)), salidas: render(asJsonObject(version.outputs)),
      unidades: Object.fromEntries(version.units.map((unit) => [unit.key, {
        firma: unit.signature, fecha: unit.generatedAt, salidas: render(asJsonObject(unit.outputs)),
      }])),
    };
  });
  return { paso: key, activa: step?.activeNumber ?? null, versiones: versions };
}

function signedBlock(value: SignedValue): SignedObject {
  const parsed = signedObjectShape.safeParse(value);
  return parsed.success ? parsed.data as SignedObject : {};
}

function mergeParameters(previous: SignedObject, incoming: JsonObject, replace: boolean, fuse: boolean): SignedObject {
  if (replace) return incoming;
  const next: SignedObject = { ...previous };
  for (const [key, value] of Object.entries(incoming)) {
    if (key === "unidades") {
      const units = asJsonObject(value);
      const current = signedBlock(previous.unidades);
      const updated = { ...current };
      for (const [unitKey, unit] of Object.entries(units)) {
        if (fuse) {
          updated[unitKey] = { ...signedBlock(current[unitKey]), ...asJsonObject(unit) };
        } else {
          updated[unitKey] = unit;
        }
      }
      next.unidades = updated;
      continue;
    }
    if (JSON.stringify(snapshot({ value: previous[key] ?? null }).json.value) === JSON.stringify(value) && Object.hasOwn(previous, key)) continue;
    next[key] = value;
  }
  return next;
}

export async function editStep(studioId: string, publicId: string, key: StepKey, input: JsonObject) {
  const replace = z.boolean().optional().parse(input.reemplazar) ?? false;
  const fuse = z.boolean().optional().parse(input.fusionar_unidades) ?? false;
  const inline = { ...input };
  delete inline.reemplazar;
  delete inline.fusionar_unidades;
  let incoming = inline;
  if (Object.hasOwn(input, "params")) incoming = asJsonObject(input.params);
  return writeStudio(studioId, async (database) => {
    const project = requireProject(await findProject(studioId, publicId, database));
    const saved = project.steps.find((step) => step.key === key);
    await assertProjectIdle(database, project.id);
    if (!saved) notFound();
    const signed = signedProjectSteps(project.steps);
    const before = pipelineSignatures(signed);
    const original = signed.get(key);
    if (!original) notFound();
    let reference = original.params;
    const activeVersion = saved.versions.find((version) => version.number === saved.activeNumber);
    if (activeVersion) reference = restoreSnapshot(asJsonObject(activeVersion.params), activeVersion.paramsExact);
    const parameters = signatureParameters(key, mergeParameters(original.params, incoming, replace, fuse), reference);
    if (key === "assets" && parameters.plan_movimiento) motionPlan.parse(parameters.plan_movimiento);
    if (key === "guion" && parameters.direccion_escenas) editedEditorialDirection(saved.outputs && asJsonObject(saved.outputs).direccion_automatica, parameters.direccion_escenas);
    if (key === "voz" && parameters.direccion_bloques) z.record(z.string(), voiceBeat).parse(parameters.direccion_bloques);
    const changed = canonicalJson(parameters) !== canonicalJson(original.params);
    if (changed) {
      const payload = snapshot(parameters);
      await saveStepFields(database, saved.id, { params: payload.json, paramsExact: payload.exact });
      await touchProject(database, project.id);
    }
    const after = pipelineSignatures(new Map(signed).set(key, { ...original, params: parameters }));
    return {
      paso: key, cambiado: changed, params: publicProjectJson(snapshot(parameters).json, publicId, new Set(project.files.map((file) => file.path))),
      estado: after.status(key), unidades_obsoletas: after.staleUnits(key),
      afectados: STEP_KEYS.filter((step) => before.status(step) !== after.status(step)),
      aguas_abajo: Object.fromEntries(descendants(key).map((step) => [step, after.staleUnits(step)])),
      avisos: [], origen: optionalText.safeParse(signed.get("ingesta")?.params.url).data ?? "",
    };
  });
}

export async function revertStep(studioId: string, publicId: string, key: StepKey, number: number) {
  return writeStudio(studioId, async (database) => {
    const project = requireProject(await findProject(studioId, publicId, database));
    await assertProjectIdle(database, project.id);
    const version = await getVersion(project.id, key, number, database);
    const saved = project.steps.find((step) => step.key === key);
    if (!version || !saved) notFound();
    const params = asJsonObject(version.params);
    const oldSteps = signedProjectSteps(project.steps);
    const prior = oldSteps.get(key);
    if (!prior) notFound();
    oldSteps.set(key, { ...prior, params: restoreSnapshot(params, version.paramsExact), units: new Map(), active: number, signature: version.signature, ownSignature: version.ownSignature });
    const signatures = pipelineSignatures(oldSteps);
    const declared = new Set(signatures.units(key));
    await saveLiveUnits(database, saved.id, version.units.map((item) => ({
      key: item.key, signature: item.signature, generatedAt: item.generatedAt,
      outputs: asJsonObject(item.outputs), outputsExact: item.outputsExact,
    })), true);
    await saveStepFields(database, saved.id, {
      activeNumber: number, params, paramsExact: version.paramsExact, signature: version.signature,
      ownSignature: version.ownSignature ?? signatures.step(key, false),
      outputs: asJsonObject(version.outputs), invalidated: saved.invalidated.filter((unit) => declared.has(unit)), metadata: asJsonObject(saved.metadata),
    });
    await touchProject(database, project.id);
    const view = requireProject(await findProject(studioId, publicId, database));
    const steps = projectSteps(view, key);
    const selected = steps.find((step) => step.id === key);
    return { paso: key, activa: number, estado: selected?.estado, params: selected?.params,
      aguas_abajo: Object.fromEntries(descendants(key).map((child) => [child, steps.find((step) => step.id === child)?.estado])),
    };
  });
}

export async function duplicateProject(
  studioId: string, publicId: string, name?: string, from?: StepKey, workshop = false, transaction?: Prisma.TransactionClient,
) {
  async function duplicate(database: Prisma.TransactionClient) {
    const source = await sourceProjectForDuplicate(database, studioId, publicId);
    if (!source || (workshop && !source.workshop)) notFound();
    await assertProjectIdle(database, source.id);
    const title = name ?? `Copia ${source.name}`;
    nameIdSchema.parse(projectSlug(title));
    const excluded = new Set<StepKey>();
    if (from) for (const key of [from, ...descendants(from)]) excluded.add(key);
    const config = { ...asJsonObject(source.config), nombre: title, taller_de_preset: workshop };
    const previous = signedProjectSteps(source.steps);
    const old = pipelineSignatures(previous);
    const active = new Map<StepKey, SignedStep>();
    const files = source.files.filter((file) =>
      !file.path.startsWith("pasos/") || source.steps.some((step) =>
        step.active && !excluded.has(stepKeySchema.parse(step.key)) &&
        (file.path.startsWith(`pasos/${step.key}/v${step.active.number}/`) || step.active.files.some((item) => item.path === file.path))));
    const copy = await insertProject(
      database, studioId, title, config, {}, source.presetId ?? undefined, files.map(({ path, artifactId }) => ({ path, artifactId })),
    );
    if (workshop) await saveProjectFields(database, copy.id, { workshop: true });

    for (const key of STEP_KEYS) {
      const previousStep = previous.get(key);
      const row = source.steps.find((step) => step.key === key);
      const target = copy.steps.find((step) => step.key === key);
      if (!previousStep || !row || !target) continue;
      let version = row.active;
      if (excluded.has(key)) version = null;
      const next: SignedStep = { ...previousStep, active: null, units: new Map(previousStep.units) };
      let outputs: JsonObject = {};
      if (version) {
        next.active = 1;
        outputs = asJsonObject(row.outputs);
      }
      if (!version) {
        next.units.clear();
        next.signature = null;
        next.ownSignature = null;
      }
      active.set(key, next);
      const desired = pipelineSignatures(active);
      if (version && previousStep.signature === old.step(key)) next.signature = desired.step(key);
      if (version && previousStep.ownSignature === old.step(key, false)) next.ownSignature = desired.step(key, false);
      for (const [unitKey, unit] of next.units) {
        if (unit.signature === old.unit(key, unitKey)) {
          next.units.set(unitKey, { ...unit, signature: desired.unit(key, unitKey) });
        }
      }

      if (version) {
        await saveStepVersion(database, {
          stepId: target.id, number: 1, params: asJsonObject(version.params), paramsExact: version.paramsExact,
          outputs: asJsonObject(version.outputs), summary: version.summary ?? {}, createdAt: version.createdAt,
          signature: next.signature, ownSignature: next.ownSignature,
        }, version.units.map((unit) => ({
          key: unit.key, signature: next.units.get(unit.key)?.signature ?? unit.signature,
          outputs: asJsonObject(unit.outputs), outputsExact: unit.outputsExact, generatedAt: unit.generatedAt,
        })), version.files);
      }
      await saveLiveUnits(database, target.id, row.units.filter((unit) => next.units.has(unit.key)).map((unit) => ({
        key: unit.key, signature: next.units.get(unit.key)?.signature ?? unit.signature,
        outputs: asJsonObject(unit.outputs), outputsExact: unit.outputsExact, generatedAt: unit.generatedAt,
      })));
      await saveStepFields(database, target.id, {
        params: asJsonObject(row.params), paramsExact: row.paramsExact, outputs,
        signature: next.signature, ownSignature: next.ownSignature, activeNumber: next.active, invalidated: row.invalidated, metadata: {},
      });
    }
    const result = projectView(requireProject(await findProject(studioId, copy.publicId, database)));
    return { ...result, copia_de: publicId, sin_hacer: [...excluded] };
  }
  if (transaction) return duplicate(transaction);
  return writeStudio(studioId, duplicate);
}

export async function applyPreset(studioId: string, publicId: string, presetId: string, production: boolean) {
  return writeStudio(studioId, async (database) => {
    const project = requireProject(await findProject(studioId, publicId, database));
    await assertProjectIdle(database, project.id);
    const preset = await findActivePreset(database, studioId, presetId);
    if (!preset) notFound();
    if (production && preset.type !== "canal") conflict("Elige un estilo de canal para aplicar su imagen y voz.");
    const existing = Object.fromEntries(project.steps.map((step) => [step.key, asJsonObject(step.params)]));
    const updates = presetParams(presetTypeSchema.parse(preset.type), asJsonObject(preset.data), existing);
    const touched: StepKey[] = [];
    for (const step of project.steps) {
      const key = stepKeySchema.parse(step.key);
      if (production && ["ingesta", "brief", "guion"].includes(key)) continue;
      const incoming = updates[key];
      if (!incoming || !Object.keys(incoming).length) continue;
      const old = signedProjectSteps([step]).get(key);
      if (!old) continue;
      const params = snapshot(mergeParameters(old.params, incoming, false, false));
      if (canonicalJson(old.params) === (params.exact ?? canonicalJson(params.json))) continue;
      await saveStepFields(database, step.id, { params: params.json, paramsExact: params.exact });
      touched.push(key);
    }
    for (const file of preset.files) {
      if (!await attachProjectFile(database, project.id, file.path, file.artifactId)) {
        conflict("Un archivo del estilo ocupa una ruta existente del proyecto.");
      }
    }
    if (touched.length || project.presetId !== preset.id) {
      await saveProjectFields(database, project.id, { presetId: preset.id, revision: { increment: 1 } });
    }
    return { aplicado: presetId, pasos: touched, cambiados: Object.fromEntries(touched.map((key) => [key, true])),
      afectados: [...new Set(touched.flatMap((key) => [key, ...descendants(key)]))], moodboard_devuelto: [] };
  });
}

export async function discardWorkshop(studioId: string, publicId: string) {
  const row = await moveProjectToTrash(studioId, publicId, undefined, true);
  if (!row) notFound();
  return { apartado: publicId, papelera: row.trashKey };
}
