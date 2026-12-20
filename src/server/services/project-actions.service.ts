import { z } from "zod";
import recipeCatalog from "@/constants/recipe-catalog.json";
import { PIPELINE, STEP_KEYS, stepKeySchema } from "@/constants/pipeline.constant";
import { adjustment, createJobInput, jobMode, requestKey } from "@/server/domain/job";
import { asJsonObject, jsonObjectSchema, type JsonObject } from "@/server/domain/json";
import { descendants, pipelineSignatures } from "@/server/domain/pipeline";
import { presetIdSchema } from "@/server/domain/project-input";
import { signedProjectSteps } from "@/server/domain/project-view";
import { unitsOf } from "@/server/domain/visual";
import { ApiError } from "@/server/errors/api-error";
import { conflict, notFound } from "@/server/http/route";
import { stepParams } from "@/server/pipeline/context";
import { listRecipes } from "@/server/repository/recipe.repository";
import { visualProject } from "@/server/repository/visual.repository";
import { enqueueJob } from "./job.service";
import { editStep } from "./project.service";

const changes = z.record(z.string(), z.boolean());
const savedRecipe = z.object({ id: presetIdSchema.optional(), nombre: z.string().trim().max(120).optional(), tareas: changes.optional(),
  ajustes: z.record(z.string(), adjustment).optional() });
export const tabInput = z.object({ modo: jobMode.default("pendientes"), receta: z.union([presetIdSchema, savedRecipe]).nullish(), tareas: changes.optional() });
const backedTasks = new Set([...STEP_KEYS, "corte"]);
const unitAddress = z.string().trim().regex(/^(?:[a-z][a-z0-9_-]*:)?[A-Za-z0-9][A-Za-z0-9_-]{0,179}$/);
const annotation = z.object({ x: z.number().min(0).max(1).optional(), y: z.number().min(0).max(1).optional() }).loose();
export const feedbackInput = z.object({ paso: stepKeySchema, unidad: unitAddress.nullish(), ejecutar: z.boolean().default(true),
  texto: z.string().trim().max(6000).default(""), trazos: z.array(annotation).max(80).default([]), modo: z.enum(["directo", "agente"]).default("directo") })
  .refine((input) => Boolean(input.texto || input.trazos.length));

async function tabPlan(studioId: string, pid: string, tabId: string, input?: z.output<typeof tabInput>) {
  const project = await visualProject(studioId, pid);
  const tab = recipeCatalog.pestanas.find((item) => item.id === tabId) ?? notFound();
  const definitions = new Set(tab.tareas.map((task) => task.id));
  const rows = await listRecipes(studioId);
  const inline = savedRecipe.safeParse(input?.receta).data;
  const explicit = presetIdSchema.safeParse(input?.receta).data ?? inline?.id;
  const stored = rows.find((row) => row.tab === tabId && (explicit ? row.publicId === explicit : row.primary));
  if (explicit && !stored) notFound();
  const current = asJsonObject(stored?.data ?? {});
  const enabled = { ...changes.safeParse(current.tareas).data, ...inline?.tareas, ...input?.tareas };
  for (const task of Object.keys(enabled)) if (!definitions.has(task)) throw new ApiError(400, "UNKNOWN_TASK", "La receta contiene una tarea de otra pestaña.");
  const graph = pipelineSignatures(signedProjectSteps(project.steps));
  const tasks = tab.tareas.map((task) => {
    const paso = stepKeySchema.parse(task.paso);
    const disponible = backedTasks.has(paso) && backedTasks.has(task.id);
    return { ...task, paso, disponible, puesta: disponible && (!task.opcional || (enabled[task.id] ?? task.de_fabrica)), al_dia: disponible && graph.status(paso) === "listo" };
  });
  const choices = tasks.filter((task) => task.puesta);
  const required = [...new Set(choices.map((task) => task.paso))];
  const missing = [...new Set(required.flatMap((step) => PIPELINE[step].dependencies.filter((dep) => !required.includes(dep) && graph.status(dep) !== "listo")))];
  const pending = choices.filter((task) => !task.al_dia);
  const adjustments = { ...z.record(z.string(), adjustment).safeParse(current.ajustes).data, ...inline?.ajustes };
  const receta = { id: stored?.publicId ?? null, nombre: inline?.nombre ?? stored?.name ?? "Receta del estudio", tareas: Object.fromEntries(tasks.map((task) => [task.id, task.puesta])), ajustes: adjustments };
  const status = { pestana: tabId, receta, tareas: tasks, familias: recipeCatalog.familias, pendientes: pending.map((task) => task.id),
    cuesta: pending.some((task) => task.cuesta), al_dia: !pending.length, faltan: missing };
  return { status, required, missing, choices, adjustments };
}

export async function tabStatus(studioId: string, pid: string, tabId: string) {
  return (await tabPlan(studioId, pid, tabId)).status;
}

export async function generateTab(studioId: string, pid: string, tabId: string, input: z.output<typeof tabInput>, key: string | null) {
  const { status, required, missing, choices, adjustments } = await tabPlan(studioId, pid, tabId, input);
  if (missing.length) conflict(`Primero ejecutá ${missing.join(", ")}.`);
  if (!required.length) throw new ApiError(400, "EMPTY_RECIPE", "La receta no deja tareas disponibles para ejecutar.");
  for (const task of status.tareas) {
    if (!task.disponible && input.tareas?.[task.id] === true) throw new ApiError(409, "TASK_UNAVAILABLE", `La tarea ${task.id} requiere una operación de legado.`);
  }
  const response = await enqueueJob(studioId, createJobInput.parse({ proyecto: pid, tipo: "pipeline", opciones: {
    selected: required, mode: input.modo, adjustment: adjustments.guion,
  } }), requestKey.optional().parse(key ?? undefined));
  return { ...response, pestana: tabId, modo: input.modo, receta: status.receta, tareas: choices.map((task) => task.id) };
}

export async function projectFeedback(studioId: string, pid: string, input: z.output<typeof feedbackInput>) {
  const project = await visualProject(studioId, pid);
  const before = pipelineSignatures(signedProjectSteps(project.steps));
  const step = input.paso;
  const params = stepParams(project, step);
  const units = unitsOf(params.unidades);
  let key = input.unidad ?? null;
  if (key && !before.units(step).includes(key)) {
    const bare = key.replace(/^escena:/, "");
    if (before.units(step).includes(bare)) key = bare;
    else if (before.units(step).includes(`escena:${bare}`)) key = `escena:${bare}`;
    else notFound();
  }
  const target = key ? units[key] ?? {} : params;
  const history = z.array(jsonObjectSchema).safeParse(target.feedback).data ?? [];
  if (history.length >= 100) conflict("El historial de feedback llegó a su límite.");
  const zones = input.trazos.flatMap((point) => {
    if (point.x == null || point.y == null) return [];
    const horizontal = point.x < 0.33 ? "izquierda" : point.x > 0.66 ? "derecha" : "centro";
    const vertical = point.y < 0.33 ? "superior" : point.y > 0.66 ? "inferior" : "medio";
    return [`${horizontal} ${vertical}`];
  });
  const note = { id: `F${String(history.length + 1).padStart(3, "0")}`, fecha: new Date().toISOString(), texto: input.texto,
    modo: input.modo, trazos: input.trazos.length, zonas: [...new Set(zones)].join(", ") };
  const feedback = [...history, note];
  let patch: JsonObject = { feedback };
  if (key) patch = { unidades: { ...units, [key]: { ...target, feedback, ...(step === "assets" && { conservar: false }) } } };
  let job: Awaited<ReturnType<typeof enqueueJob>> | null = null;
  if (input.ejecutar) {
    const id = key?.replace(/^escena:/, "");
    if (id && !/^S\d{3}$/.test(id)) conflict("La regeneración de esta unidad requiere el motor de legado.");
    job = await enqueueJob(studioId, createJobInput.parse({ proyecto: pid, tipo: "step", opciones: { selected: [step],
      overrides: { [step]: patch }, units: id ? [id] : undefined, mode: "todo" } }));
  } else await editStep(studioId, pid, step, { params: patch });
  const after = pipelineSignatures(signedProjectSteps((await visualProject(studioId, pid)).steps));
  return { paso: step, unidad: key, nota: note, afectadas: after.staleUnits(step), estado: after.status(step),
    aguas_abajo: Object.fromEntries(descendants(step).map((id) => [id, after.staleUnits(id)])),
    trabajo_id: job?.trabajo_id ?? null, eventos: job?.eventos ?? null };
}
