import { z } from "zod";
import { studioRoute, jsonBody } from "@/server/http/route";
import { jsonResponse } from "@/utils/handlers/apiError.handler";
import { prepareVoiceComparison, voiceComparisonResponse } from "@/server/services/voice-comparison.service";

const input = z.object({ modelo: z.enum(["elevenlabs/eleven-v4-turbo", "elevenlabs/eleven-v4"]) }).strict();
export function POST(request: Request) {
  return studioRoute(request, true, async studio => jsonResponse(await prepareVoiceComparison(studio, (await jsonBody(request, input)).modelo)));
}
export function GET(request: Request) {
  return studioRoute(request, false, async studio => voiceComparisonResponse(request, studio, input.parse({ modelo: new URL(request.url).searchParams.get("modelo") }).modelo));
}
