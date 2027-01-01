import { STORY_SECONDS } from "@/constants/story.constant";
import { shortRequestSchema } from "@/schemas/short.schema";
import { asJsonObject } from "@/server/domain/json";
import { shortProfile } from "@/server/domain/short";
import { shortCover } from "@/server/domain/short-cover";
import { viewJob } from "@/server/domain/job";
import { findShort, listShorts } from "@/server/repository/short.repository";
import type { ShortSummary } from "@/interfaces/short.interface";
import { createProject } from "./project.service";
import { exportView } from "./export.service";
import { shortGenerationChoice } from "./short-setup.service";
import { editCast } from "./cast.service";
import { saveReference, normalizeReference } from "./visual-reference.service";
import { defaultVoice, type SpeechModel } from "@/schemas/speech.schema";
import { speechVoices } from "./speech-catalog.service";
import { ApiError } from "@/server/errors/api-error";
function automaticShortDuration(config: unknown, measured: unknown, target: number) {
  const actual = Number(measured);
  return asJsonObject(config).flujo_idea_v2 && Number.isFinite(actual) && actual > 0 ? Math.round(actual * 10) / 10 : target;
}
export async function selectAutomaticVoice(selected?: { modo: "automatica" | "manual"; modelo?: SpeechModel; id?: string }) {
  const model = selected?.modelo ?? defaultVoice.modelo_openrouter;
  const voices = await speechVoices(model);
  const id = selected?.id ?? defaultVoice.voz_openrouter;
  if (!voices.includes(id) || (selected?.modo === "manual" && !selected.id)) {
    throw new ApiError(400, "OPENROUTER_VOICE_UNAVAILABLE", "Elegí una voz disponible para este modelo de OpenRouter.");
  }
  return { proveedor: "openrouter", modelo_openrouter: model, voz_openrouter: id, voz_nombre: id, modo: selected?.modo ?? "automatica" };
}

export async function createShort(studioId: string, input: unknown) {
  const request = shortRequestSchema.parse(input);
  const choice = await shortGenerationChoice(studioId, { modelo: request.modelo, esfuerzo: request.esfuerzo });
  const automatic = Boolean(request.flujo_idea_v2);
  let voice;
  if (automatic) voice = await selectAutomaticVoice(request.voz);
  if (automatic && (request.referencia || request.elenco?.length)) throw new ApiError(400, "REFERENCES_DISABLED", "El flujo nuevo crea su propio elenco. Quitá las imágenes adjuntas para generar.");
  if (request.referencia) await normalizeReference(request.referencia);
  for (const member of request.elenco ?? []) await normalizeReference({ imagen: member.imagen });
  const created = await createProject(studioId, {
    nombre: request.idea.replace(/\s+/g, " ").slice(0, 100), material: request.idea,
    formato: "vertical", duracion_objetivo_s: request.duracion, modelo: choice.modelo, esfuerzo: choice.esfuerzo,
    config: { shorts: { version: 1, duration: request.duracion, style: request.estilo, ...(request.premium && { modalidad: "premium" }) }, idea: request.idea, ...(automatic ? { flujo_idea_v2: true, guion_verificable: request.duracion === STORY_SECONDS, ...(request.premium && { caricatura_v1: request.premium.bases }), historias_animadas: request.estilo === "comic", comic_editorial: request.estilo === "comic", editorial_fotograma_v1: request.estilo === "comic", motor_3d: request.estilo === "3d", modo_visual: "automatico", voz_automatica: voice } : { preset_narrativo: request.preset_narrativo ?? "historia_dinamica", modo_visual: request.movimiento ?? "hibrido" }) },
  });
  if (request.referencia) await saveReference(studioId, created.proyecto.id, request.referencia);
  for (const member of request.elenco ?? []) await editCast(studioId, created.proyecto.id, member);
  return created;
}
export async function shortsForStudio(studioId: string, page = 0, selectedId?: string) {
  const found = await listShorts(studioId, page);
  const rows = found.slice(0, 24);
  if (selectedId && !rows.some((entry) => entry.publicId === selectedId)) {
    const selected = await findShort(studioId, selectedId);
    if (selected) rows.push(selected);
  }
  const shorts: ShortSummary[] = [];
  for (const row of rows) {
    const profile = shortProfile(row.config);
    if (!profile) continue;
    const render = asJsonObject(row.steps.find((step) => step.key === "render")?.outputs ?? {});
    const portada = shortCover(row.publicId, row.steps.find((step) => step.key === "assets")?.outputs, row.files);
    const video = await exportView(studioId, row.publicId, render.exportacion, render.resolucion);
    let work: ShortSummary["trabajo"] = null;
    if (row.jobs[0]) {
      const job = viewJob(row.jobs[0]);
      let result: Record<string, unknown> | null = null;
      if (job.resultado) result = asJsonObject(job.resultado);
      work = { ...job, resultado: result };
    }
    shorts.push({ id: row.publicId, nombre: row.name, idea: String(asJsonObject(row.config).idea ?? row.name),
      duracion: automaticShortDuration(row.config, render.duracion, profile.duration), estilo: profile.style, actualizado: row.updatedAt.toISOString(),
      portada, video: video ?? { estado: "pendiente" }, trabajo: work });
  }
  let siguiente: number | null = null;
  if (found.length > 24) siguiente = page + 1;
  return { shorts, siguiente };
}
