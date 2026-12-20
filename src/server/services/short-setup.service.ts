import type { CodexModel, CodexState, ConnectionAction, ConnectionSetup, GenerationChoice } from "@/interfaces/connection.interface";
import { connectionActionSchema } from "@/schemas/connection.schema";
import { providerMode } from "@/server/config/worker";
import { ApiError } from "@/server/errors/api-error";
import { codexConnection } from "@/server/providers/codex-connection";
import { checkProviders, editProviderKeys, providerStatus } from "./provider.service";
import { chooseShortModel, completeShortSetup } from "@/server/domain/short-setup";
import { providerSecrets } from "@/server/repository/provider.repository";
import { providerSecretStoreAvailable } from "@/server/security/local-secret-store";

const fixtureGlobal = globalThis as typeof globalThis & { deltaFixtureCodexConnections?: Map<string, CodexState> };
const fixtureConnections = fixtureGlobal.deltaFixtureCodexConnections ??= new Map<string, CodexState>();
const fixtureModels: CodexModel[] = [
  { model: "gpt-6-luna", displayName: "GPT-6 Luna · simulado", description: "Catálogo de prueba, sin consumo de tu cuenta.", defaultReasoningEffort: "high", isDefault: true,
    supportedReasoningEfforts: [{ reasoningEffort: "low", description: "Rápido" }, { reasoningEffort: "medium", description: "Equilibrado" }, { reasoningEffort: "high", description: "Mayor profundidad" }] },
  { model: "gpt-6.2-sol", displayName: "GPT-6.2 Sol · simulado", description: "Segunda opción de prueba.", defaultReasoningEffort: "medium", isDefault: false,
    supportedReasoningEfforts: [{ reasoningEffort: "medium", description: "Equilibrado" }, { reasoningEffort: "high", description: "Mayor profundidad" }, { reasoningEffort: "xhigh", description: "Profundidad extra" }] },
];

async function codexState(studioId: string): Promise<CodexState> {
  if (providerMode() === "fixture") return fixtureConnections.get(studioId) ?? { conectado: false, modelos: fixtureModels, plan: null, login: null, error: null };
  try { return await (await codexConnection(studioId)).read(); }
  catch { return { conectado: false, modelos: [], plan: null, login: null, error: "Codex no está disponible. Reintentá la conexión o verificá la instalación del servidor." }; }
}

export async function shortSetup(studioId: string): Promise<ConnectionSetup> {
  const [presence, codex, saved] = await Promise.all([providerStatus(studioId), codexState(studioId), providerSecrets(studioId)]);
  const simulated = providerMode() === "fixture";
  const store = providerSecretStoreAvailable();
  return completeShortSetup({ simulado: simulated, codex, cartesia: Boolean(presence.cartesia?.puesta),
    openrouter: Boolean(presence.openrouter?.puesta), almacen: store }, saved.some((entry) => entry.provider === "openrouter" && Boolean(entry.ciphertext)), true, false);
}

export async function changeShortSetup(studioId: string, raw: unknown, signal: AbortSignal): Promise<ConnectionSetup> {
  const action: ConnectionAction = connectionActionSchema.parse(raw);
  if (action.accion === "clave") await editProviderKeys(studioId, { [action.proveedor]: action.clave });
  else if (action.accion === "comprobar") {
    const checks = await checkProviders(studioId, signal);
    const invalid = checks.filter((entry) => ["cartesia", "openrouter"].includes(entry.proveedor) && !["ok", "sin_clave"].includes(entry.estado));
    if (invalid.length) throw new ApiError(409, "PROVIDER_CHECK_FAILED", `Revisá la conexión de ${invalid.map((entry) => entry.proveedor).join(" y ")}. La credencial guardada no se pudo validar.`);
  } else if (providerMode() === "fixture") {
    if (!fixtureConnections.has(studioId) && fixtureConnections.size >= 64) throw new ApiError(429, "FIXTURE_LIMIT", "Reiniciá el servidor de prueba para ensayar más cuentas.");
    const current = await codexState(studioId);
    if (action.accion === "conectar" && !current.conectado) current.login = { url: null, codigo: "DEMO-DELTA", vence: new Date(Date.now() + 900_000).toISOString() };
    if (action.accion === "completar_simulacion") { current.conectado = true; current.plan = "Simulado"; current.login = null; }
    if (action.accion === "cancelar" || action.accion === "desconectar") { current.conectado = false; current.plan = null; current.login = null; }
    fixtureConnections.set(studioId, current);
  } else {
    if (action.accion === "completar_simulacion") throw new ApiError(400, "LIVE_LOGIN_REQUIRED", "Completá el acceso en el sitio oficial de ChatGPT.");
    const connection = await codexConnection(studioId);
    if (action.accion === "conectar") await connection.start();
    if (action.accion === "cancelar") await connection.cancel();
    if (action.accion === "desconectar") await connection.logout();
  }
  return shortSetup(studioId);
}

export async function shortGenerationChoice(studioId: string, requested: Partial<GenerationChoice>, voiceProvider: "openrouter" | "cartesia" = "openrouter"): Promise<GenerationChoice> {
  const setup = await shortSetup(studioId);
  if (voiceProvider === "openrouter") return chooseShortModel(setup, requested);
  return chooseShortModel(completeShortSetup({ simulado: setup.simulado, codex: setup.codex, cartesia: setup.cartesia,
    openrouter: setup.openrouter, almacen: setup.almacen }, Boolean(setup.cartesia), false, true), requested);
}
