import { speechModel, openRouterSpeechVoices } from "@/server/providers/openrouter-speech";
import { studioRoute } from "@/server/http/route";
import { jsonResponse } from "@/utils/handlers/apiError.handler";
import { presentOpenRouterVoices } from "@/server/domain/openrouter-voice";

export function GET(request: Request) {
  return studioRoute(request, false, async () => {
    const model = speechModel.parse(new URL(request.url).searchParams.get("modelo"));
    return jsonResponse({ modelo: model, voces: presentOpenRouterVoices(await openRouterSpeechVoices(model, request.signal)) });
  });
}
