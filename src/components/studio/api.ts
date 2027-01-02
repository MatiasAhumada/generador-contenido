import axios from "axios";
import { z } from "zod";

const client = axios.create({ timeout: 25_000 });
const errorSchema = z.object({ error: z.string().optional() });
const csrfSchema = z.object({ csrfToken: z.string() });
export const jsonMap = z.record(z.string(), z.unknown());
export const localMedia = z.string().max(4096).refine((path) => {
  if (!/^\/(?:a|api)\//.test(path) || path.includes("\\") || /\s/.test(path)) return false;
  if (!URL.canParse(path, "https://studio.invalid")) return false;
  try {
    const decoded = decodeURIComponent(path.split(/[?#]/, 1)[0]);
    return !decoded.includes("\\") && !decoded.split("/").some((segment) => segment === ".." || segment === ".");
  } catch { return false; }
});
export type JsonMap = z.output<typeof jsonMap>;

export const projectSchema = z.object({ id: z.string(), nombre: z.string(), creado: z.coerce.string(), actualizado: z.coerce.string(),
  video_light: z.boolean().optional(), estilo_light: z.unknown().optional() });
export const projectsSchema = z.object({ proyectos: z.array(projectSchema) });
export type StudioProject = z.output<typeof projectSchema>;

export const jobSchema = z.object({ id: z.string(), nombre: z.string(), proyecto: z.string(), paso: z.string().nullable(), estado: z.string(),
  estado_interno: z.string(), progreso: z.number(), progreso_estimado: z.number(), mensaje: z.string(), inicio: z.number(),
  cancelar: z.boolean(), requiere_revision: z.boolean(), resultado: jsonMap.nullable(), simulado: z.boolean().default(false), fin: z.number().nullish() });
export type StudioJob = z.output<typeof jobSchema>;
export const jobsSchema = z.object({ trabajos: z.array(jobSchema) });
export const queuedSchema = z.object({ trabajo_id: z.string(), eventos: z.string() });

const versionSchema = z.object({ n: z.number(), activa: z.boolean(), fecha: z.coerce.string(), resumen: z.unknown() });
const stepSchema = z.object({ id: z.string(), estado: z.string(), version: z.number().nullable(), params: jsonMap, salidas: jsonMap,
  versiones: z.array(versionSchema), unidades: z.array(z.string()), unidades_obsoletas: z.array(z.string()) });
export type StudioStep = z.output<typeof stepSchema>;
export const detailSchema = z.object({ proyecto: projectSchema.extend({ config: jsonMap.optional() }), pasos: z.array(stepSchema), trabajos: z.array(jobSchema),
  video: z.object({ estado: z.string(), vista: localMedia.optional(), descarga: localMedia.optional(), vence: z.string().optional() }) });
export type StudioDetail = z.output<typeof detailSchema>;
export const costSchema = z.object({
  presupuesto: z.object({
    estimated: z.string(), actual: z.string(), reserved: z.string(), dailyAvailable: z.string(),
    fees: z.string(), retries: z.string(), voice: z.string(), pending: z.boolean(), committed: z.string(),
  }),
  total_usd: z.number(), total_simulado_usd: z.number(), presupuesto_usd: z.string().nullable(), disponible_usd: z.string().nullable() });
export type StudioCost = z.output<typeof costSchema>;

export const conversationSchema = z.object({
  id: z.uuid(), proyecto: z.string(), ocupada: z.boolean(),
  turnos: z.array(z.object({ n: z.number(), quien: z.enum(["tu", "asistente"]), texto: z.string(),
    estado: z.enum(["listo", "pensando", "cancelado", "error"]), trabajo_id: z.uuid().optional() })),
});

export function apiMessage(error: unknown) {
  if (axios.isAxiosError(error)) {
    const details = errorSchema.safeParse(error.response?.data);
    return details.data?.error ?? "No se pudo conectar con el estudio. Volvé a intentar.";
  }
  if (error instanceof Error && !(error instanceof z.ZodError)) return error.message;
  return "La respuesta del estudio no tiene el formato esperado.";
}

function handleSession(error: unknown): never {
  if (axios.isAxiosError(error) && error.response?.status === 401 && window.location.pathname !== "/login") {
    const login = new URL("/login", window.location.origin);
    login.searchParams.set("next", window.location.pathname + window.location.search);
    window.location.replace(login);
  }
  throw error;
}

export async function readApi<T>(url: string, schema: z.ZodType<T>, signal?: AbortSignal) {
  const entry = await client.get<unknown>(url, { signal }).catch(handleSession);
  return schema.parse(entry.data);
}

export async function mutateApi<T>(method: "POST" | "PUT" | "PATCH" | "DELETE", url: string, schema: z.ZodType<T>, data?: object | null, key?: string) {
  const csrf = await readApi("/api/csrf", csrfSchema);
  const headers: Record<string, string> = { "X-CSRF-Token": csrf.csrfToken };
  if (key) headers["Idempotency-Key"] = key;
  const entry = await client.request<unknown>({ method, url, data, headers, timeout: url.endsWith("/animacion/prueba") || url.endsWith("/editorial/escenas") ? 240_000 : url.endsWith("/voces/comparar") ? 140_000 : undefined }).catch(handleSession);
  return schema.parse(entry.data);
}

export const idPath = (value: string) => encodeURIComponent(value);
export const usd = (value: number | string) => new Intl.NumberFormat("es", { style: "currency", currency: "USD", currencyDisplay: "code", maximumFractionDigits: 4 }).format(Number(value));
export const displayDate = (value: string | number) => new Intl.DateTimeFormat("es-AR", { dateStyle: "medium", timeZone: "America/Argentina/Buenos_Aires" }).format(new Date(value));
export const displayTime = (value: string | number) => new Intl.DateTimeFormat("es-AR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Argentina/Buenos_Aires" }).format(new Date(value)).replace(/[\u00a0\u202f]/g, " ");
export const shortTime = (seconds: number) => `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
