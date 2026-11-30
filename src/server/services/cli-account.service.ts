import { providerMode, studioProviders } from "@/server/config/worker";
import { ApiError } from "@/server/errors/api-error";
import { notFound } from "@/server/http/route";
import { codexLogout, codexSession } from "@/server/providers/codex";

export const CODEX_ID = "codex";
export const ASSISTANT_ADJUSTMENT = { model: "gpt-6-luna", effort: "medium" } as const;

export async function cliStatus(studioId: string, signal: AbortSignal) {
  const simulado = providerMode() === "fixture";
  let estado = "sin_sesion";
  if (simulado) estado = "ok";
  else {
    try {
      if (!studioProviders(studioId).codexHome) estado = "sin_configurar";
      else if (await codexSession(studioId, signal)) estado = "ok";
    } catch {
      signal.throwIfAborted();
      estado = "no_disponible";
    }
  }
  const conectada = estado === "ok";
  return { id: CODEX_ID, proveedor: CODEX_ID, etiqueta: "Codex", entrada: conectada, conectada, estado, simulado };
}

export async function cliAccounts(studioId: string, signal: AbortSignal) {
  return { cuentas: [await cliStatus(studioId, signal)], max: 1, proveedor: CODEX_ID };
}

export async function cliAction(studioId: string, id: string, action: string, method: string, signal: AbortSignal) {
  if (id !== CODEX_ID) notFound();
  if (action === "probar" && method === "POST") {
    const salud = await cliStatus(studioId, signal);
    return { salud, cuentas: [salud] };
  }
  if (action === "entrar" && method === "POST") {
    return { ...(await cliAccounts(studioId, signal)), intento: { estado: "terminal", instrucciones: "Iniciá sesión con codex login desde la terminal asignada al estudio." } };
  }
  if (action === "entrar" && method === "DELETE") return { ...(await cliAccounts(studioId, signal)), cancelado: false };
  if (action === "codigo" && method === "POST") throw new ApiError(409, "CLI_TERMINAL_ONLY", "Ingresá el código en la terminal que inició el acceso de Codex.");
  if (action === "salir" && method === "POST") {
    if (providerMode() === "fixture") return { ...(await cliAccounts(studioId, signal)), ok: true, simulado: true };
    let ok = false;
    try { ok = await codexLogout(studioId, signal); } catch { signal.throwIfAborted(); }
    if (!ok) throw new ApiError(409, "CLI_LOGOUT_UNAVAILABLE", "No se pudo cerrar la sesión de Codex del estudio.");
    return { ...(await cliAccounts(studioId, signal)), ok, dicho: "Sesión de Codex cerrada." };
  }
  notFound();
}
