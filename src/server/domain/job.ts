import { z } from "zod";
import type { Job } from "@/generated/prisma/client";
import { jsonObjectSchema } from "@/server/domain/json";
import { presetIdSchema, slugSchema } from "@/server/domain/project-input";
import { BUDGET_STOPS, JOB_STATES_ES, MAX_REQUEST_ID } from "@/constants/jobs.constant";
import { stepKeySchema } from "@/constants/pipeline.constant";
export const verticalStep = stepKeySchema;
export const VERTICAL_STEPS = verticalStep.options;
export type VerticalStep = (typeof VERTICAL_STEPS)[number];
export const jobMode = z.enum(["pendientes", "todo"]);
export const executionMode = z.enum(["fixture", "live"]);
export const jobKind = z.enum(["pipeline", "step", "preview", "rewrite", "rerecord", "voice-design", "style-guide", "catalog-design", "moodboard", "visual-proposal", "cast-frame"]);
export const requestKey = z.string().trim().min(1).max(MAX_REQUEST_ID).regex(/^[a-zA-Z0-9._:-]+$/);
export const jobId = z.uuid();
const requestedSteps = z.array(verticalStep).min(1).max(8);
export const sceneIds = z.array(presetIdSchema).min(1).max(600);
export const stageOverrides = z.partialRecord(verticalStep, jsonObjectSchema);
export const effortSchema = z.string().regex(/^[a-z][a-z0-9_-]{0,31}$/);
export const modelSchema = z.string().regex(/^(?:haiku|sonnet|opus|gpt-[a-z0-9][a-z0-9.-]{0,63})$/);
export const voiceId = z.string().trim().min(1).max(128).regex(/^[A-Za-z0-9_-]+$/);
export const languageCode = z.string().trim().regex(/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/);
export const adjustment = z.object({ modelo: modelSchema.optional(), esfuerzo: effortSchema.optional() });
const note = z.string().trim().min(1).max(6_000);
export const stageKey = z.enum(["origen", "guion", "voz", "imagenes", "callouts", "montaje", "video"]);
export const chainInput = z.object({
  modo: jobMode.default("pendientes"),
  pasos: requestedSteps.optional(),
  pestanas: z.union([stageKey, z.array(stageKey).min(1).max(7)]).optional(),
  tanda: stageKey.optional(),
  params: stageOverrides.default({}),
  modelo: modelSchema.optional(), esfuerzo: effortSchema.optional(),
});
export const singleStepInput = z.object({
  params: jsonObjectSchema.optional(),
  unidades: sceneIds.optional(),
  todo: z.boolean().optional(), retomar: z.boolean().optional(),
  modelo: modelSchema.optional(), esfuerzo: effortSchema.optional(),
});
export const previewInput = z.object({
  segundos: z.number().min(1).max(45).optional().default(12),
  params: jsonObjectSchema.optional().default({}), voz_id: voiceId.optional(),
  texto: z.string().trim().min(1).max(900).optional(),
});
export const rewriteInput = z.object({
  bloque: presetIdSchema.optional(),
  bloques: z.array(presetIdSchema).min(1).max(30).optional(),
  peticion: note,
  modelo: modelSchema.optional(), esfuerzo: effortSchema.optional(),
});
export const rerecordInput = z.object({
  peticion: note.optional(), modelo: modelSchema.optional(), esfuerzo: effortSchema.optional(),
});
export const voiceDesignInput = z.object({
  encargo: note, idioma: languageCode.default("es"), modelo: modelSchema.optional(), esfuerzo: effortSchema.optional(),
});
const commandOptions = z.object({
  selected: requestedSteps.optional(), mode: jobMode.default("pendientes"),
  overrides: stageOverrides.default({}), adjustment: adjustment.optional(),
  preview: previewInput.optional(), blocks: z.array(presetIdSchema).optional(), note: note.optional(),
  section: presetIdSchema.optional(), voiceLanguage: languageCode.optional(), preset: presetIdSchema.optional(),
  units: sceneIds.optional(), visual: jsonObjectSchema.optional(),
});
export const createJobInput = z.object({
  proyecto: slugSchema, tipo: jobKind.default("pipeline"), opciones: commandOptions.default({ mode: "pendientes", overrides: {} }),
});
export const jobPayload = z.object({
  providerMode: executionMode, adjustment: z.object({ model: modelSchema, effort: effortSchema }),
  estimatedUsd: z.string().nullable(), rateUsd: z.string().nullable(), stageMs: z.array(z.number().int().positive()),
  effectiveVoice: jsonObjectSchema, title: z.string(),
  preview: previewInput.optional(), blocks: z.array(presetIdSchema).optional(), note: note.optional(),
  section: presetIdSchema.optional(), voiceLanguage: languageCode.optional(), preset: presetIdSchema.optional(),
  units: sceneIds.optional(), visual: jsonObjectSchema.optional(), imageRate: z.string().optional(),
});
export interface JobClaim { id: string; studioId: string; leaseId: string; kind?: string; }
export interface ArtifactDraft { name: string; checksum: string; bytes: bigint; remoteKey?: string; remoteBucket?: string; projectPath?: string; }
export interface PublishedUnit { key: string; outputs: import("./json").JsonObject; stale?: boolean; }
export interface ExportDraft { id: string; checksum: string; bytes: bigint; }
export interface StageResult {
  outputs: import("./json").JsonObject; files: ArtifactDraft[]; size: number;
  scriptCorrection?: import("./json").JsonObject; units?: PublishedUnit[]; export?: ExportDraft;
}
export function viewJob(job: Job) {
  const payload = jobPayload.parse(job.payload);
  const active = job.state === "running";
  let estimated = job.progress;
  if (active && job.startedAt && job.estimatedMs) {
    estimated = Math.max(estimated, Math.min(9900, Math.floor((Date.now() - job.startedAt.getTime()) * 10_000 / job.estimatedMs)));
  }
  const progress = job.progress / 10_000;
  return {
    id: job.id, nombre: job.kind, proyecto: job.projectKey, paso: job.phase, unidades: payload.units ?? payload.blocks ?? [],
    estado: JOB_STATES_ES[job.state], estado_interno: job.state, progreso: progress, observado: progress,
    progreso_estimado: estimated / 10_000, segundos_estimados: job.estimatedMs / 1000,
    mensaje: job.message, publico: job.message, resultado: job.result, error: job.errorCode,
    inicio: (job.startedAt ?? job.createdAt).getTime() / 1000,
    fin: job.endedAt && job.endedAt.getTime() / 1000, cancelar: Boolean(job.cancelAt),
    pausado_por_presupuesto: job.state === "failed" && BUDGET_STOPS.includes(job.errorCode ?? ""),
    requiere_revision: job.state === "review", intento: job.attempt, simulado: payload.providerMode === "fixture",
  };
}
