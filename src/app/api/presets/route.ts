import catalog from "@/constants/voice-presets.json";
import { studioRoute } from "@/server/http/route";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export function GET(request: Request) {
  return studioRoute(request, false, async () => jsonResponse(catalog));
}
