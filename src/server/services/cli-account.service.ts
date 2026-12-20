import { providerMode } from "@/server/config/worker";
import { ApiError } from "@/server/errors/api-error";
import { notFound } from "@/server/http/route";
import { codexSession } from "@/server/providers/codex";
import { changeShortSetup } from "./short-setup.service";

export const CODEX_ID = "codex";
export const ASSISTANT_ADJUSTMENT = { model: "gpt-6-luna", effort: "medium" } as const;

export async function cliStatus(studioId: string, signal: AbortSignal) {
  const simulado = providerMode() === "fixture";
  let estado = "sin_sesion";
  if (simulado) estado = "ok";
  else {
    try {
      if (await codexSession(studioId, signal)) estado = "ok";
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
    const setup = await changeShortSetup(studioId, { accion: "conectar" }, signal);
    return { ...(await cliAccounts(studioId, signal)), intento: setup.codex };
  }
  if (action === "entrar" && method === "DELETE") {
    await changeShortSetup(studioId, { accion: "cancelar" }, signal);
    return { ...(await cliAccounts(studioId, signal)), cancelado: true };
  }
  if (action === "codigo" && method === "POST") throw new ApiError(409, "CHATGPT_LOGIN_REQUIRED", "Ingresá el código únicamente en el enlace oficial de ChatGPT que muestra la interfaz.");
  if (action === "salir" && method === "POST") {
    await changeShortSetup(studioId, { accion: "desconectar" }, signal);
    return { ...(await cliAccounts(studioId, signal)), ok: true, dicho: "Sesión de Codex cerrada." };
  }
  notFound();
}
