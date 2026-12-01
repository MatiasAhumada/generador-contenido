import { presetInputSchema } from "@/server/domain/preset";
import { studioRoute, jsonBody } from "@/server/http/route";
import { listPresets, savePreset } from "@/server/services/preset.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export function GET(request: Request) {
  return studioRoute(request, false, async (studioId) => {
    return jsonResponse(await listPresets(studioId));
  });
}

export function POST(request: Request) {
  return studioRoute(request, true, async (studioId) => {
    return jsonResponse(await savePreset(studioId, await jsonBody(request, presetInputSchema)));
  });
}
