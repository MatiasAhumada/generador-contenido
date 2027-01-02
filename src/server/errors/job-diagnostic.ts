import { appendFile, mkdir } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import { z } from "zod";
import { ApiError } from "./api-error";
import { StageFailure, EditorialClipFailure } from "./job-errors";

const codePattern = /^[A-Z][A-Z0-9_]{1,79}$/;
const codes = z.object({ code: z.string().regex(codePattern).optional(), status: z.number().int().min(100).max(599).optional(), exitCode: z.number().int().nullable().optional() });
const messages: Record<string, string> = {
  EDITORIAL_SCENE_FRAME_REQUIRED: "Falta una base individual vigente y revisada para algún plano. Abrí Una base por plano; no se anima la lámina histórica ni imágenes con collage o subtítulos incrustados.",
  DAILY_BUDGET_EXCEEDED: "Trabajo pausado hasta disponer de saldo diario (UTC).",
  SHORT_BUDGET_EXCEEDED: "Las operaciones pendientes superarían el límite acumulado vigente de esta tarjeta. Revisá Cotizar corrección completa. Se conservan costos y reservas inciertas.",
  CLIP_CAPABILITY_BLOCKED: "Los fotogramas están guardados. Falta soporte del modelo de video; abrí Imágenes → Producción híbrida para ver la condición y reanudar clips o elegir gráficos explícitamente.",
  CLIP_PENDING: "Los fotogramas están guardados y el clip no está confirmado. Abrí Imágenes → Producción híbrida para reanudar; no se repiten imágenes ni solicitudes inciertas.",
  OPENROUTER_BALANCE: "OpenRouter indicó saldo insuficiente. Revisá el saldo de tu cuenta; no se repitió el envío automáticamente.",
  OPENROUTER_AUTH: "OpenRouter rechazó la credencial o el acceso al modelo. Revisá la conexión del estudio.",
  OPENROUTER_RATE_LIMIT: "OpenRouter limitó temporalmente las solicitudes. Esperá antes de reintentar.",
  CAST_DIRECTION_REQUIRED: "El análisis o reparto del elenco está desactualizado. Reanudá desde Imágenes; la voz corregida y el video anterior se conservan.",
  CAST_FRAME_REQUIRED: "El montaje no acredita fotogramas condicionados por el elenco. Abrí Material → Elenco y reanudá desde Imágenes. No se exportaron personajes genéricos.",
  CAST_FRAME_BLOCKED: "El fotograma quedó bloqueado antes del envío. Abrí Editar y regenerar → Material → Elenco para ver qué capacidad del modelo falta.",
  CAST_ANALYSIS_FAILED: "No se pudo analizar un personaje. Revisá su estado en Material → Elenco y reintentá su análisis.",
  CAST_ASSIGNMENT_INVALID: "El reparto no coincide con los actores guardados. Revisá Material → Elenco y reintentá la etapa o el fotograma; se conserva el video anterior.",
  CAST_CHANGED: "El elenco cambió. Prepará otra vez la dirección del fotograma desde Material.",
  REFERENCE_ANALYSIS_FAILED: "No se pudo analizar la foto. Abrí Editar y regenerar → Referencia visual para ver el motivo, reemplazarla o quitarla explícitamente.",
  REFERENCE_NOT_HONORED: "No se pudo respetar la referencia visual. Revisá su motivo en Editar y regenerar → Referencia visual. Se conserva el video anterior; podés reemplazar o quitar la foto.",
  REFERENCE_DELIVERY_UNCERTAIN: "Hay un fotograma sin entrega confirmada; no se repitió el cobro. Revisá la referencia en el editor.",
  MOTION_PLAN_REQUIRED: "Falta un plan de acciones vigente. Abrí Escenas animadas, revisá cada escena y guardá el plan antes de continuar.",
  MOTION_NOT_DETECTED: "No se detectó una acción visible con el fondo fijo. Revisá el plan de la escena y su prueba de cinco segundos.",
  MOTION_RENDER_FAILED: "No se pudo renderizar la escena por capas. Probá la escena de cinco segundos antes de volver a montar.",
  CODEX_LOGIN_REQUIRED: "La sesión de Codex no está disponible. Volvé a conectar Codex y reintentá solo el guion.",
  CODEX_QUOTA: "Codex alcanzó su límite de uso. Esperá a que se restablezca o cambiá de modelo antes de reintentar el guion.",
  CODEX_BINARY: "No se pudo iniciar Codex. Revisá su instalación en el servidor y reintentá el guion.",
  CODEX_SHARED_HOME: "La sesión de Codex requiere un directorio privado para este estudio. Revisá la configuración del servidor.",
  CODEX_FAILED: "Codex no completó la solicitud. Revisá su conexión y reintentá solo el guion desde la edición avanzada.",
  CODEX_SCHEMA_REJECTED: "Codex rechazó el formato solicitado por el servidor. Actualizá el estudio y reintentá solo el guion; no hace falta cambiar tu cuenta.",
  CODEX_MODEL_UNAVAILABLE: "El modelo elegido no está disponible para esta sesión de Codex. Revisá el selector antes de reintentar solo el guion.",
  CODEX_CONFIGURATION: "La configuración del CLI de Codex no es compatible. Revisá la instalación del servidor antes de reintentar el guion.",
  CODEX_TIMEOUT: "Codex agotó el tiempo de respuesta. Reintentá solo el guion o elegí otro modelo.",
  CODEX_OUTPUT_LIMIT: "La respuesta de Codex excedió el tamaño permitido. Reintentá solo el guion.",
  CODEX_INVALID_RESPONSE: "Codex no devolvió un documento JSON válido. Reintentá solo el guion.",
  STORY_UNVERIFIED: "Guion bloqueado. Revisá la originalidad, el giro y las fuentes independientes de cada dato antes de volver a generar.",
  RESEARCH_REQUIRED: "No se confirmó la búsqueda web de la investigación. Reintentá solo el guion.",
  SHORT_RESEARCH_FAILED: "No se pudo completar la investigación. Revisá la conexión de Codex y reintentá solo el guion.",
  SHORT_PLAN_INVALID: "La respuesta no tiene el formato de guion esperado. Reintentá solo el guion desde la edición avanzada.",
  SHORT_SCENES_INVALID: "El guion no respeta la cantidad de escenas del short. Reintentá solo el guion.",
  SHORT_SOURCES_INVALID: "La investigación no incluyó al menos dos fuentes consultadas. Reintentá solo el guion.",
  SHORT_PROFILE_INVALID: "El formato del short no es válido. Revisá su duración en la edición avanzada.",
  WORKER_MODE_MISMATCH: "El worker y el trabajo usan modos de proveedor distintos. Reiniciá ambos con la misma configuración.",
  PROVIDER_UNCERTAIN: "No se pudo confirmar una operación del proveedor. Revisá el trabajo antes de volver a generar.",
  PROVIDER_RESULT_UNAVAILABLE: "El proveedor confirmó una operación cuyo archivo no se pudo recuperar. Revisá el trabajo antes de regenerar.",
};
const validationCodes = new Set(["EDITORIAL_SCENE_FRAME_REQUIRED", "SHORT_DIRECTION_INVALID", "SHORT_PLAN_INVALID", "SHORT_SCENES_INVALID", "SHORT_SOURCES_INVALID", "SHORT_PROFILE_INVALID", "VALIDATION_FAILED"]);
const safeFields = new Set(["voz_principal", "genero", "guion","investigacion", "resumen", "fuentes", "titulo", "url", "aporte", "avisos", "simulada", "bloques", "id", "texto", "direccion", "camara", "publicacion", "descripcion", "hashtags", "musica", "bpm", "notas", "caracter", "providerMode", "adjustment", "model", "effort", "rateUsd", "stageMs", "estimatedUsd", "escenas", "personajes", "elenco", "personaje", "foco", "movimiento", "ritmo", "utileria", "cambio", "intensidad", "inicio_s", "fin_s", "anticipacion_s", "accion_s", "reaccion_s", "cierre_s"]);

function referenceDiagnostic(issue: unknown) {
 const parsed=z.object({params:z.object({reference:z.string().regex(/^P\d{3}$/),declaredIds:z.array(z.string().regex(/^P\d{3}$/)).max(8)})}).safeParse(issue);
 return parsed.success?parsed.data.params:{};
}

export function publicJobFailure(error: unknown, stage: string, phase: string): StageFailure {
  let code = "STAGE_FAILED";
  if ((error instanceof StageFailure || error instanceof ApiError) && codePattern.test(error.code)) code = error.code;
  else if (error instanceof z.ZodError) code = "VALIDATION_FAILED";
  let message = error instanceof EditorialClipFailure ? error.message : code === "SHORT_DIRECTION_INVALID" && error instanceof StageFailure && error.message.startsWith("Dirección:") ? error.message : messages[code];
  if (!message) {
    message = "No se pudo completar esta etapa. Revisá el trabajo y reintentá la etapa desde la edición avanzada.";
    if (phase === "publish") message = "No se pudo guardar el resultado de esta etapa. Revisá el almacenamiento del servidor antes de reintentar.";
    else if (stage === "guion") message = "No se pudo completar el guion. Revisá el diagnóstico con la referencia del trabajo y reintentá solo el guion.";
    else if (code === "VALIDATION_FAILED") message = "Los datos de esta etapa no tienen el formato esperado. Revisalos en la edición avanzada antes de reintentar.";
  }
  return new StageFailure(code, message);
}

export function jobDiagnostic(error: unknown, jobId: string, stage: string, phase: string) {
  const failure = publicJobFailure(error, stage, phase);
  let category = "internal";
  if (validationCodes.has(failure.code)) category = "validation";
  else if (/^(?:CODEX_|SHORT_RESEARCH_|RESEARCH_|CARTESIA_|OPENROUTER_)/.test(failure.code)) category = "provider";
  if (phase === "publish") category = "persistence";
  const causes = [];
  let current: unknown = error;
  for (let index = 0; index < 4 && current; index++) {
    let type = "unknown";
    if (current instanceof StageFailure) type = "StageFailure";
    else if (current instanceof ApiError) type = "ApiError";
    else if (current instanceof z.ZodError) type = "ZodError";
    else if (current instanceof TypeError) type = "TypeError";
    else if (current instanceof SyntaxError) type = "SyntaxError";
    else if (current instanceof Error) type = "Error";
    const metadata = codes.safeParse(current).data ?? {};
    const issues = [];
    if (current instanceof z.ZodError) {
      for (const issue of current.issues.slice(0, 12)) issues.push({ code: issue.code, ...(issue.code === "unrecognized_keys" ? { keys: issue.keys.slice(0, 8).map(key=>safeFields.has(key)?key:"field") } : {}), ...(issue.code === "custom" && /^[A-Z_]{3,60}$/.test(issue.message) ? { rule: issue.message } : {}), ...(issue.code === "custom" && issue.message === "CHARACTER_NOT_DEFINED" ? referenceDiagnostic(issue) : {}), ...(typeof issue.path[2] === "number" && issue.path[1] === "escenas" ? { scene: `S${String(issue.path[2]+1).padStart(3,"0")}` } : {}), path: issue.path.slice(0, 8).map((part) => {
        if (Number.isSafeInteger(part)) return String(part);
        if (safeFields.has(String(part))) return String(part);
        return "field";
      }) });
    }
    const frames = [];
    if (current instanceof Error) {
      const prefix = resolve(process.cwd(), "src").replaceAll("\\", "/") + "/";
      for (const line of (current.stack ?? "").split("\n").slice(1, 12)) {
        const normalized = line.replaceAll("\\", "/");
        const offset = normalized.indexOf(prefix);
        if (offset < 0) continue;
        const frame = normalized.slice(offset + prefix.length).match(/^([A-Za-z0-9_./[\]-]+):(\d+):(\d+)/);
        if (frame) frames.push({ file: `src/${frame[1]}`, line: Number(frame[2]), column: Number(frame[3]) });
      }
    }
    causes.push({ type, ...metadata, issues, frames });
    if (current instanceof Error) current = current.cause;
    else break;
  }
  return { version: 1, at: new Date().toISOString(), jobId, stage, phase, code: failure.code, category, causes };
}

export async function recordJobDiagnostic(error: unknown, jobId: string, stage: string, phase: string): Promise<void> {
  const diagnostic = jobDiagnostic(error, jobId, stage, phase);
  try {
    z.uuid().parse(jobId);
    let root = resolve(process.cwd(), ".local", "job-diagnostics");
    if (process.env.STUDIO_DIAGNOSTIC_ROOT) root = z.string().refine(isAbsolute).parse(process.env.STUDIO_DIAGNOSTIC_ROOT);
    await mkdir(root, { recursive: true, mode: 0o700 });
    await appendFile(join(root, `${jobId}.jsonl`), JSON.stringify(diagnostic) + "\n", { mode: 0o600 });
  } catch {
    console.error(JSON.stringify({ event: "JOB_DIAGNOSTIC_UNAVAILABLE", jobId, stage, code: diagnostic.code }));
  }
  console.error(JSON.stringify({ event: "JOB_STAGE_FAILED", ...diagnostic }));
}
