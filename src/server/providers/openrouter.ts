import { STUDIO_NAME } from "@/constants/brand.constant";
import axios from "axios";
import { z } from "zod";
import { providerKey } from "@/server/services/provider.service";
import { usdInput } from "@/server/domain/money";
import type { imageOptions } from "@/server/domain/visual";
import { ProviderRejected, StageFailure } from "@/server/errors/job-errors";

const IMAGE_URL = "https://openrouter.ai/api/v1/images";
const IMAGE_LIMIT = 25 * 1024 * 1024;
const imageResult = z.object({ data: z.array(z.object({ b64_json: z.string().max(IMAGE_LIMIT) })).nonempty(),
  usage: z.object({ cost: usdInput.nullish() }).nullish() });

export async function generateImage(input: { studio: string; prompt: string; aspect: string;
  options: ReturnType<typeof imageOptions>; references: Buffer[]; signal: AbortSignal; provider?: string }) {
  const key = await providerKey(input.studio, "openrouter");
  if (!key) throw new ProviderRejected("OPENROUTER_CONFIG", "Configurá la clave de OpenRouter para este estudio.");
  const options = input.options;
  if (input.references.length > options.model.referencias) {
    throw new ProviderRejected("OPENROUTER_REFERENCES", "El modelo elegido admite menos referencias por imagen.");
  }
  const response = await axios.post<unknown>(IMAGE_URL, {
    model: options.modelo_openrouter, prompt: input.prompt, n: 1, aspect_ratio: input.aspect,
    resolution: options.resolution, output_format: options.model.formato ?? undefined,
    ...(input.provider && { provider: { only: [input.provider] } }),
    input_references: input.references.map((image) => ({ type: "image_url", image_url: { url: `data:image/webp;base64,${image.toString("base64")}` } })),
  }, {
    headers: { Authorization: `Bearer ${key}`, "X-Title": STUDIO_NAME },
    signal: AbortSignal.any([input.signal, AbortSignal.timeout(240_000)]), maxRedirects: 0,
    maxContentLength: IMAGE_LIMIT, maxBodyLength: IMAGE_LIMIT, validateStatus: () => true,
  });
  if (response.status === 402) throw new ProviderRejected("OPENROUTER_BALANCE", "OpenRouter indicó saldo insuficiente. Revisá el saldo de tu cuenta antes de reintentar.");
  if ([401, 403].includes(response.status)) throw new ProviderRejected("OPENROUTER_AUTH", "OpenRouter rechazó la credencial o el acceso al modelo. Revisá la conexión.");
  if (response.status === 429) throw new ProviderRejected("OPENROUTER_RATE_LIMIT", "OpenRouter limitó temporalmente las solicitudes. Esperá antes de reintentar.");
  if ([400, 404, 422].includes(response.status)) {
    throw new ProviderRejected("OPENROUTER_REJECTED", "OpenRouter rechazó la solicitud de imagen.");
  }
  if (response.status !== 200) throw new StageFailure("OPENROUTER_UNAVAILABLE", "No se pudo confirmar la solicitud de imagen.");
  const data = imageResult.safeParse(response.data);
  if (!data.success) throw new StageFailure("OPENROUTER_INVALID", "OpenRouter devolvió una imagen incompleta.");
  return { bytes: Buffer.from(data.data.data[0].b64_json, "base64"), cost: data.data.usage?.cost ?? undefined };
}
