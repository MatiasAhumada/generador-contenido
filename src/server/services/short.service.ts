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
import { providerMode } from "@/server/config/worker";
import { voiceCatalog } from "@/server/providers/cartesia";
import { openRouterSpeechVoices, speechModel } from "@/server/providers/openrouter-speech";
import { ApiError } from "@/server/errors/api-error";
function automaticShortDuration(config: unknown, measured: unknown, target: number) {
  const actual = Number(measured);
  return asJsonObject(config).flujo_idea_v2 && Number.isFinite(actual) && actual > 0 ? Math.round(actual * 10) / 10 : target;
}
export async function selectAutomaticVoice(studioId: string, _idea: string, selected?: { modo: "automatica" | "manual"; id?: string }) {
  const voices = providerMode() === "fixture" ? [
    { id: "11111111-1111-4111-8111-111111111111", nombre: "Micaela", idioma: "es", nativa: true },
    { id: "22222222-2222-4222-8222-222222222222", nombre: "Felipe", idioma: "es", nativa: true },
  ] : await voiceCatalog(studioId, selected?.modo === "manual" ? undefined : "es", false);
  return selectShortVoice(voices, selected);
}
export function selectShortVoice(voices: { id: string; nombre: string; idioma: string; nativa: boolean }[], selected?: { modo: "automatica" | "manual"; id?: string }) {
  const manual = selected?.modo === "manual";
  if (manual) {
    const voice = voices.find(voice => voice.id === selected.id);
    if (!voice) throw new ApiError(400, "CARTESIA_VOICE_UNAVAILABLE", "La voz manual no figura en el catálogo de Cartesia. Elegí otra o comprobá tu clon.");
    return { voz_id: voice.id, voz_nombre: voice.nombre, modo: "manual" };
  }
  const eligible = voices.filter(voice => voice.idioma.split("-")[0] === "es" || voice.nativa);
  if (!eligible.length) throw new ApiError(409, "CARTESIA_VOICES_REQUIRED", "Cartesia no devolvió voces aptas para español. Revisá la conexión y reintentá.");
  const micaela = eligible.find(voice => voice.nombre.trim().toLocaleLowerCase("es") === "micaela");
  if (!micaela) throw new ApiError(409, "CARTESIA_MICAELA_UNAVAILABLE", "Micaela no está disponible en Cartesia. Elegí una voz manual en Voz, como Felipe si aparece en tu catálogo, o reintentá cuando vuelva.");
  return { voz_id: micaela.id, voz_nombre: micaela.nombre, modo: "automatica" };
}
export async function createShort(studioId: string, input: unknown) {
  const request = shortRequestSchema.parse(input);
  const provider = request.voz?.proveedor ?? "openrouter";
  const choice = await shortGenerationChoice(studioId, { modelo: request.modelo, esfuerzo: request.esfuerzo }, provider);
  const automatic = request.flujo_idea_v2 === true;
  const voice = automatic ? provider === "openrouter" ? await (async () => {
    const model = speechModel.parse(request.voz?.modelo ?? "elevenlabs/eleven-v4-turbo");
    const voices = providerMode() === "fixture" ? ["sarah", "laura", "george"] : await openRouterSpeechVoices(model);
    const id = request.voz?.id ?? "sarah";
    if (!voices.includes(id)) throw new ApiError(400, "OPENROUTER_VOICE_UNAVAILABLE", "Esa voz no figura en el modelo de OpenRouter elegido.");
    return { proveedor: "openrouter", modelo_openrouter: model, voz_openrouter: id, voz_nombre: id, modo: request.voz?.modo ?? "automatica" };
  })() : { ...await selectAutomaticVoice(studioId, request.idea, request.voz), proveedor: "cartesia" } : null;
  if (automatic && (request.referencia || request.elenco?.length)) throw new ApiError(400, "REFERENCES_DISABLED", "El flujo nuevo crea su propio elenco. Quitá las imágenes adjuntas para generar.");
  if (request.referencia) await normalizeReference(request.referencia);
  for (const member of request.elenco ?? []) await normalizeReference({ imagen: member.imagen });
  const created = await createProject(studioId, {
    nombre: request.idea.replace(/\s+/g, " ").slice(0, 100), material: request.idea,
    formato: "vertical", duracion_objetivo_s: request.duracion, modelo: choice.modelo, esfuerzo: choice.esfuerzo,
    config: { shorts: { version: 1, duration: request.duracion, style: request.estilo }, idea: request.idea, ...(automatic ? { flujo_idea_v2: true, historias_animadas: request.estilo === "comic", comic_editorial: request.estilo === "comic", editorial_fotograma_v1: request.estilo === "comic", motor_3d: request.estilo === "3d", modo_visual: "automatico", voz_automatica: voice } : { preset_narrativo: request.preset_narrativo ?? "historia_dinamica", modo_visual: request.movimiento ?? "hibrido" }) },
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
