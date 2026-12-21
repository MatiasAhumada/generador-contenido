import axios from "axios";
import { STUDIO_NAME } from "@/constants/brand.constant";
import { ProviderRejected, StageFailure } from "@/server/errors/job-errors";
import { providerKey } from "@/server/services/provider.service";

export const origin = "https://openrouter.ai";
export const mediaBase = origin + "/api/v1";
export const catalogLimits = { timeout: 12_000, maxRedirects: 0, maxContentLength: 2_000_000 };

export async function headers(studio: string) {
  const key = await providerKey(studio, "openrouter");
  if (!key) throw new ProviderRejected("OPENROUTER_CONFIG", "Conectá OpenRouter antes de generar medios.");
  return { Authorization: "Bearer " + key, "X-Title": STUDIO_NAME };
}

export async function mediaResponse<Result>(request: Promise<Result>, signal?: AbortSignal, catalog = false): Promise<Result> {
  try {
    return await request;
  } catch (error) {
    signal?.throwIfAborted();
    const failure = axios.isAxiosError(error);
    const status = failure && error.response?.status;
    if (status === 401 || status === 403) throw new ProviderRejected("OPENROUTER_AUTH", "Revisá la clave de OpenRouter y el acceso al modelo.");
    if (status === 402) throw new ProviderRejected("OPENROUTER_BALANCE", "Revisá el saldo de OpenRouter.");
    if (status === 429) throw new ProviderRejected("OPENROUTER_RATE_LIMIT", "OpenRouter limitó las solicitudes. Esperá antes de reintentar.");
    if (status === 400 || status === 404 || status === 422) throw new ProviderRejected("OPENROUTER_REJECTED", "Revisá el modelo y sus parámetros en OpenRouter.");
    let Failure = StageFailure;
    if (catalog) Failure = ProviderRejected;
    if (failure && ["ECONNABORTED", "ETIMEDOUT"].includes(error.code ?? "")) throw new Failure("OPENROUTER_TIMEOUT", "OpenRouter tardó demasiado. Revisá el estado antes de reintentar.");
    throw new Failure("OPENROUTER_UNAVAILABLE", "No se pudo confirmar la respuesta de OpenRouter. Revisá la conexión.");
  }
}
