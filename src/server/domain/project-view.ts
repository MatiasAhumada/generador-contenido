import { z } from "zod";
import { PIPELINE, STEP_KEYS, type StepKey, stepKeySchema } from "@/constants/pipeline.constant";
import type { Project, StepState, StepUnit, StepVersion } from "@/generated/prisma/client";
import { signatureParameters } from "./signature-parameters";
import { asJsonObject, type JsonValue } from "./json";
import { restoreSnapshot } from "./legacy-json";
import { pipelineSignatures, type SignedStep, type SignedUnit } from "./pipeline";
import type { ProjectDetails } from "@/server/repository/project.repository";

const stringSchema = z.string();
const publicValueSchema = z.json();
const legacyPath = /^(?:[A-Za-z]:[/\\]|[/\\])/;
const localMediaPrefix = "pasos/";

export function projectFileUrl(publicId: string, file: string): string {
  const path = file.split("/").map(encodeURIComponent).join("/");
  return `/a/${encodeURIComponent(publicId)}/${path}`;
}

export function normalizedMediaPath(value: string): string {
  return value.replace(/\\/g, "/").replace(/^\.\//, "");
}

export function publicProjectJson(value: unknown, publicId: string, files: Set<string>): JsonValue {
  if (Array.isArray(value)) return value.map((entry) => publicProjectJson(entry, publicId, files));
  if (value && Object.getPrototypeOf(value) === Object.prototype) {
    const object = asJsonObject(value);
    return Object.fromEntries(Object.entries(object).map(([key, entry]) => [key, publicProjectJson(entry, publicId, files)]));
  }
  const text = stringSchema.safeParse(value);
  if (text.success) {
    const normalized = normalizedMediaPath(text.data);
    if (files.has(normalized)) return projectFileUrl(publicId, normalized);
    if (legacyPath.test(text.data)) {
      const matching = [...files].filter((file) => normalized.endsWith(`/${file}`)).sort((left, right) => right.length - left.length);
      if (matching[0]) return projectFileUrl(publicId, matching[0]);
      if (!normalized.startsWith("/a/") && !normalized.startsWith("/api/")) return "";
    }
    if (normalized.startsWith(localMediaPrefix) && normalized.includes("../")) return "";
  }
  return publicValueSchema.parse(value);
}

export function signedProjectSteps(steps: (StepState & { units: StepUnit[]; versions?: Pick<StepVersion, "number" | "params" | "paramsExact">[] })[]): Map<StepKey, SignedStep> {
  const parsed = new Map<StepKey, SignedStep>();
  for (const row of steps) {
    const key = stepKeySchema.parse(row.key);
    const units = new Map<string, SignedUnit>();
    for (const unit of row.units) {
      units.set(unit.key, {
        signature: unit.signature, outputs: restoreSnapshot(asJsonObject(unit.outputs), unit.outputsExact),
      });
    }
    const params = restoreSnapshot(asJsonObject(row.params), row.paramsExact);
    const activeVersion = row.versions?.find((version) => version.number === row.activeNumber);
    let signatureParams = params;
    if (activeVersion) signatureParams = signatureParameters(key, params, restoreSnapshot(asJsonObject(activeVersion.params), activeVersion.paramsExact));
    parsed.set(key, {
      params: signatureParams, active: row.activeNumber,
      signature: row.signature, ownSignature: row.ownSignature, invalidated: row.invalidated, units,
    });
  }
  return parsed;
}

export function projectSummary(project: Project) {
  const config = asJsonObject(project.config);
  return {
    id: project.publicId, nombre: project.name, creado: project.createdAt, actualizado: project.updatedAt,
    video_light: Boolean(config["_video_light"] ?? config["video_light"]),
    estilo_light: config["_estilo_light"] ?? config["estilo_light"] ?? "",
  };
}

export function projectSteps(project: ProjectDetails, complete?: StepKey) {
  const filePaths = new Set(project.files.map((file) => file.path));
  const signatures = pipelineSignatures(signedProjectSteps(project.steps));
  return STEP_KEYS.map((key) => {
    const step = project.steps.find((candidate) => candidate.key === key);
    const definition = PIPELINE[key];
    const exposedOutputs = publicProjectJson(step?.outputs ?? {}, project.publicId, filePaths);
    const active = step?.activeNumber ?? null;
    const summary = {
      id: key, nombre: definition.name, depende_de: definition.dependencies, admite_unidades: definition.hasUnits,
      estado: signatures.status(key), version: active, activa: active, version_activa: active,
      por_unidades: definition.hasUnits, acepta_unidades: definition.hasUnits,
      num_versiones: step?.versions.length ?? 0, trabajo: null, trabajo_id: null, mensaje: "",
      firma: signatures.step(key), firma_guardada: step?.signature ?? null,
      params: publicProjectJson(step?.params ?? {}, project.publicId, filePaths), salidas: exposedOutputs,
      unidades: signatures.units(key), unidades_obsoletas: signatures.staleUnits(key),
      versiones: (step?.versions ?? []).sort((left, right) => left.number - right.number).map((item) => ({
        n: item.number, activa: item.number === active, fecha: item.createdAt, firma: item.signature,
        unidades: item._count.units, resumen: publicProjectJson(item.summary, project.publicId, filePaths),
      })),
    };
    if (complete !== key) return summary;
    return {
      ...summary,
      historico: summary.versiones,
      detalle_unidades: [...new Set([...summary.unidades, ...(step?.units.map((unit) => unit.key) ?? [])])].sort().map((unit) => ({
        id: unit, obsoleta: summary.unidades_obsoletas.includes(unit), firma: signatures.unit(key, unit),
        salidas: publicProjectJson(step?.units.find((saved) => saved.key === unit)?.outputs ?? {}, project.publicId, filePaths),
      })),
    };
  });
}

export function projectView(project: ProjectDetails) {
  const files = new Set(project.files.map((file) => file.path));
  const config = publicProjectJson(project.config, project.publicId, files);
  const render = project.steps.find((step) => step.key === "render");
  const historicalVideo = `pasos/render/v${render?.activeNumber}/video.mp4`;
  let video: { estado: string; vista?: string; descarga?: string } = { estado: "sin_video" };
  if (files.has(historicalVideo)) {
    const url = projectFileUrl(project.publicId, historicalVideo);
    video = { estado: "anterior", vista: url, descarga: url };
  } else if (asJsonObject(render?.outputs ?? {}).exportacion || asJsonObject(render?.outputs ?? {}).mux) {
    video = { estado: "vencido" };
  }
  return {
    proyecto: { ...projectSummary(project), config, trabajos: [] },
    pasos: projectSteps(project), trabajos: [], video,
  };
}
