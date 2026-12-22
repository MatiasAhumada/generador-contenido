import { headers, mediaBase, mediaResponse } from "./openrouter-client";
import { imageModels, imageSettings } from "@/server/domain/visual";
import { imageCatalog, imageProvider } from "./reference-image";
import axios from "axios";
import { z } from "zod";
import { usdInput } from "@/server/domain/money";
import type { ImageRequest } from "@/interfaces/media.interface";
import { ProviderRejected, StageFailure } from "@/server/errors/job-errors";

const IMAGE_URL = mediaBase + "/images";
const IMAGE_LIMIT = 25 * 1024 * 1024;
const imageResult = z.object({ data: z.array(z.object({ b64_json: z.base64().min(1).max(IMAGE_LIMIT) })).nonempty(),
  usage: z.object({ cost: usdInput.nullish() }).nullish() });

export async function generateImage(input: ImageRequest, authorize = headers) {
  const options = input.options;
  const model = imageModels[imageSettings.shape.modelo_openrouter.parse(options.modelo_openrouter)];
  if (input.references.length > model.referencias) {
    throw new ProviderRejected("OPENROUTER_REFERENCES", "El modelo elegido admite menos referencias por imagen.");
  }
  const catalog = await imageCatalog(input.studio, options.modelo_openrouter, input.signal, authorize);
  const provider = imageProvider(catalog, options.modelo_openrouter, input.aspect, options.resolution, model.formato, input.references.length, input.provider, input.expectedUsd);
  const response = await mediaResponse(axios.post<unknown>(IMAGE_URL, {
    model: options.modelo_openrouter, prompt: input.prompt, n: 1, aspect_ratio: input.aspect,
    resolution: options.resolution, output_format: model.formato ?? undefined,
    provider: { only: [provider], allow_fallbacks: false },
    input_references: input.references.map((image) => ({ type: "image_url", image_url: { url: `data:image/webp;base64,${image.toString("base64")}` } })),
  }, {
    headers: await authorize(input.studio), signal: input.signal, timeout: 240_000, maxRedirects: 0,
    maxContentLength: IMAGE_LIMIT, maxBodyLength: IMAGE_LIMIT,
  }), input.signal);
  const data = imageResult.safeParse(response.data);
  if (!data.success) throw new StageFailure("OPENROUTER_INVALID", "OpenRouter devolvió una imagen incompleta.");
  return { bytes: Buffer.from(data.data.data[0].b64_json, "base64"), cost: data.data.usage?.cost ?? undefined };
}
