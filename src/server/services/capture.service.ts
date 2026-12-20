import { randomUUID } from "node:crypto";
import { z } from "zod";
import { createJobInput, requestKey } from "@/server/domain/job";
import { asJsonObject, jsonObjectSchema, type JsonObject } from "@/server/domain/json";
import { publicProjectJson } from "@/server/domain/project-view";
import { ApiError } from "@/server/errors/api-error";
import { conflict, jsonBody, notFound } from "@/server/http/route";
import { stepParams } from "@/server/pipeline/context";
import { storedScenes } from "@/server/pipeline/visual-plan";
import type { ProjectDetails } from "@/server/repository/project.repository";
import { attachVisualFiles, editProjectConfig, visualProject } from "@/server/repository/visual.repository";
import { enqueueJob } from "./job.service";
import { readVisualForm, stageVisualImage, unitEdits } from "./visual.service";

const shot = z.string().regex(/^S\d{3}$/);
const position = z.object({ paso: z.enum(["callouts", "render"]).default("callouts"), escena: shot.optional(),
  t_video: z.coerce.number().min(0).max(7200).optional(), t_escena: z.coerce.number().min(0).max(30).optional() });
const caption = z.string().trim().max(3000);
const marks = z.array(z.json()).max(80);
const allCaptures = z.array(z.object({ ...position.shape, id: z.uuid(), escena: shot, imagen: z.string(), comentario: caption,
  trazos: marks, aplicada: z.boolean(), fecha: z.string(), unidad: z.string(), t_video: z.number(), t_escena: z.number() })).max(300);

function placed(project: ProjectDetails, where: z.output<typeof position>) {
  const known = storedScenes(project);
  if (!known.success) conflict("Generá el plan visual antes de guardar capturas.");
  const time = where.t_video;
  if (!where.escena && time == null) throw new ApiError(400, "CAPTURE_POSITION", "Indicá un plano o el segundo del video.");
  const scene = known.data.find((scene) => where.escena === scene.id || (!where.escena && time != null && time >= scene.t_in && time < scene.t_out));
  if (!scene) notFound();
  const offset = Math.max(0, Math.min(scene.t_out - scene.t_in, where.t_escena ?? (time ?? scene.t_in) - scene.t_in));
  return { paso: where.paso, escena: scene.id, unidad: `escena:${scene.id}`, t_escena: offset, t_video: scene.t_in + offset,
    imagen: scene.imagen ?? null, frase: scene.texto };
}

function exposed(project: ProjectDetails, data: unknown, attachment?: string) {
  const files = new Set(project.files.map((file) => file.path));
  if (attachment) files.add(attachment);
  return publicProjectJson(data, project.publicId, files);
}

export async function captureInfo(studioId: string, pid: string, query: URLSearchParams, context = false) {
  const project = await visualProject(studioId, pid);
  if (context) return exposed(project, placed(project, position.parse(Object.fromEntries(query))));
  const stored = allCaptures.parse(asJsonObject(project.config).capturas ?? []);
  const entries = stored.filter((item) => (!query.get("paso") || item.paso === query.get("paso")) &&
    (!query.get("escena") || item.escena === query.get("escena")) && (query.get("pendientes") !== "1" || !item.aplicada));
  return exposed(project, { proyecto: pid, capturas: entries, total: entries.length, pendientes: entries.filter((item) => !item.aplicada).length });
}

export async function createCapture(request: Request, studioId: string, pid: string) {
  const project = await visualProject(studioId, pid);
  let input: JsonObject;
  let bytes: Buffer;
  if (request.headers.get("content-type")?.startsWith("multipart/form-data")) {
    const form = await readVisualForm(request);
    const file = form.get("imagen") ?? form.get("png") ?? form.get("captura");
    if (!(file instanceof File) || file.size > 10 * 1024 * 1024) throw new ApiError(400, "INVALID_CAPTURE", "Adjuntá una imagen válida.");
    bytes = Buffer.from(await file.arrayBuffer());
    const fields = Object.fromEntries([...form].filter(([, value]) => !(value instanceof File)));
    input = asJsonObject(fields);
    if (input.trazos) {
      try { input.trazos = marks.parse(JSON.parse(z.string().parse(input.trazos))); }
      catch { throw new ApiError(400, "INVALID_CAPTURE", "Los trazos de la captura no son válidos."); }
    }
  } else {
    input = await jsonBody(request, jsonObjectSchema);
    const encoded = z.string().trim().max(1_950_000).parse(input.imagen_b64 ?? input.imagen)
      .replace(/^data:image\/(?:png|jpeg|webp);base64,/, "");
    if (!/^[a-zA-Z0-9+/]+={0,2}$/.test(encoded)) throw new ApiError(400, "INVALID_CAPTURE", "La imagen codificada no es válida.");
    bytes = Buffer.from(encoded, "base64");
  }
  const temporal = placed(project, position.parse(input));
  const newCapture = { ...temporal, id: randomUUID(), comentario: caption.parse(input.comentario ?? input.texto ?? ""),
    trazos: marks.parse(input.trazos ?? []), aplicada: false, fecha: new Date().toISOString() };
  const draft = await stageVisualImage(studioId, bytes, request.signal, { id: project.id, name: project.publicId });
  const [path] = await attachVisualFiles(studioId, pid, "capturas", [draft], (config, saved) => {
    const stored = allCaptures.parse(config.capturas ?? []);
    if (stored.length >= 300) conflict("El proyecto llegó al límite de capturas.");
    config.capturas = [...stored, { ...newCapture, imagen: saved[0] }];
  });
  return exposed(project, { captura: { ...newCapture, imagen: path }, contexto: temporal }, path);
}

export function deleteCapture(studioId: string, pid: string, id: string) {
  return editProjectConfig(studioId, pid, (config) => {
    const previous = allCaptures.parse(config.capturas ?? []);
    if (!previous.some((capture) => capture.id === id)) notFound();
    config.capturas = previous.filter((capture) => capture.id !== id);
    return { borrada: id };
  });
}

export async function applyCaptures(studioId: string, pid: string, input: JsonObject, key: string | null) {
  const project = await visualProject(studioId, pid);
  const selected = new Set(z.array(z.uuid()).max(300).parse(input.capturas ?? []));
  const candidates = allCaptures.parse(asJsonObject(project.config).capturas ?? [])
    .filter((capture) => !capture.aplicada && (!selected.size || selected.has(capture.id)));
  if (!candidates.length) conflict("No hay capturas pendientes.");
  const edits = new Map<string, { notes: string[]; images: string[] }>();
  for (const candidate of candidates) {
    const change = edits.get(candidate.escena) ?? { notes: [], images: [] };
    change.notes.push(candidate.comentario || `Revisar el encuadre en el segundo ${candidate.t_video.toFixed(2)}.`);
    change.images.push(candidate.imagen);
    edits.set(candidate.escena, change);
  }
  const overrides = unitEdits(stepParams(project, "assets").unidades, Object.fromEntries([...edits].map(([id, change]) => [id,
    { direccion: change.notes.join("\n").slice(0, 3000), referencias: change.images.slice(0, 14), conservar: false }])));
  return enqueueJob(studioId, createJobInput.parse({ proyecto: pid, tipo: "pipeline", opciones: {
    selected: input.modo === "solo_assets" ? ["assets"] : ["render"], overrides: { assets: { unidades: overrides } },
    units: [...edits.keys()], visual: { appliedCaptures: candidates.map((capture) => capture.id) },
  } }), requestKey.optional().parse(key ?? undefined));
}
