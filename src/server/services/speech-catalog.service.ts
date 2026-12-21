import { providerMode } from "@/server/config/worker";
import { ProviderRejected } from "@/server/errors/job-errors";
import { ApiError } from "@/server/errors/api-error";
import { speech } from "@/server/providers/openrouter-speech";
import type { SpeechModel } from "@/schemas/speech.schema";

export async function speechVoices(model: SpeechModel, signal?: AbortSignal): Promise<string[]> {
  if (providerMode() === "fixture") return ["sarah", "laura", "george"];
  try {
    return await speech.voices(model, signal);
  } catch (error) {
    if (!(error instanceof ProviderRejected)) throw error;
    let status = 502;
    if (error.code === "OPENROUTER_RATE_LIMIT") status = 429;
    if (error.code === "OPENROUTER_TIMEOUT") status = 504;
    throw new ApiError(status, error.code, error.message);
  }
}
