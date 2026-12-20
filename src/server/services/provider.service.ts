import axios from "axios";
import { z } from "zod";
import { providerMode, studioProviders } from "@/server/config/worker";
import { ApiError } from "@/server/errors/api-error";
import { providerSecrets, storeProviderSecrets } from "@/server/repository/provider.repository";
import { openSecret, sealSecret } from "@/server/security/provider-secret";

const providers = ["cartesia", "openrouter", "jamendo", "freesound"] as const;
type Provider = "cartesia" | "openrouter" | "jamendo" | "freesound";
const secretValue = z.string().trim().min(1).max(1000).regex(/^[!-~]+$/);
const update = z.union([secretValue, z.null(), z.object({ clave: secretValue.nullable() }).strict()]);
const secretInput = z.object({ cartesia: update.optional(), openrouter: update.optional(),
  jamendo: update.optional(), freesound: update.optional() }).strict();
const endpoints: Record<Provider, string> = { cartesia: "https://api.cartesia.ai/voices?limit=1",
  openrouter: "https://openrouter.ai/api/v1/key", jamendo: "https://api.jamendo.com/v3.0/tracks/",
  freesound: "https://freesound.org/apiv2/me/" };

function fromEnvironment(studioId: string): Record<Provider, string | undefined> {
  const source = studioProviders(studioId);
  return { cartesia: source.cartesiaKey, openrouter: source.openRouterKey,
    jamendo: source.jamendoClientId, freesound: source.freesoundApiKey };
}

export async function providerStatus(studioId: string) {
  const saved = new Map((await providerSecrets(studioId)).map((row) => [row.provider, Boolean(row.ciphertext)]));
  const fallback = fromEnvironment(studioId);
  return Object.fromEntries(providers.map((provider) => [provider, { puesta: saved.get(provider) ?? Boolean(fallback[provider]) }]));
}

export async function providerKey(studioId: string, provider: Provider) {
  const found = (await providerSecrets(studioId)).find((entry) => entry.provider === provider);
  if (!found) return fromEnvironment(studioId)[provider];
  if (!found.ciphertext) return undefined;
  return openSecret(found.ciphertext, studioId, provider);
}

export async function editProviderKeys(studioId: string, input: unknown) {
  const config = secretInput.parse(input);
  const values = [];
  for (const provider of providers) {
    const field = config[provider];
    if (field === undefined) continue;
    const literal = secretValue.safeParse(field);
    const value = literal.success ? literal.data : z.object({ clave: secretValue.nullable() }).nullable().parse(field)?.clave;
    values.push({ provider, ciphertext: value ? sealSecret(value, studioId, provider) : null });
  }
  if (values.length) await storeProviderSecrets(studioId, values);
  return providerStatus(studioId);
}

export async function checkProviders(studioId: string, signal: AbortSignal) {
  const fixture = providerMode() === "fixture";
  const status = await providerStatus(studioId);
  return Promise.all(providers.map(async (proveedor) => {
    if (!status[proveedor]?.puesta) return { proveedor, estado: "sin_clave", simulado: fixture };
    try {
      const key = await providerKey(studioId, proveedor);
      if (!key) return { proveedor, estado: "sin_clave", simulado: fixture };
      if (fixture) return { proveedor, estado: "ok", simulado: true };
      const headers: Record<string, string> = {};
      if (proveedor === "cartesia") { headers["Cartesia-Version"] = "2026-08-14"; headers.Authorization = `Bearer ${key}`; }
      if (proveedor === "openrouter") headers.Authorization = `Bearer ${key}`;
      if (proveedor === "freesound") headers.Authorization = `Token ${key}`;
      const params = proveedor === "jamendo" ? { client_id: key, format: "json", limit: 1 } : undefined;
      const response = await axios.get(endpoints[proveedor], { headers, params, maxRedirects: 0, timeout: 8000, signal,
        maxContentLength: 100_000, validateStatus: () => true });
      let estado = "error";
      if (response.status === 200) estado = "ok";
      if ([401, 403].includes(response.status)) estado = "credenciales";
      if (response.status === 429) estado = "limitado";
      return { proveedor, estado, simulado: false };
    } catch (error) {
      signal.throwIfAborted();
      return { proveedor, estado: error instanceof ApiError ? "almacen_no_disponible" : "sin_respuesta", simulado: fixture };
    }
  }));
}
