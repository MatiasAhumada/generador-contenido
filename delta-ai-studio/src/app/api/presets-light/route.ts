import { studioRoute } from "@/server/http/route";
import { listPresets } from "@/server/services/preset.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export function GET(request: Request) {
  return studioRoute(request, false, async (studioId) => {
    return jsonResponse(await listPresets(studioId, true));
  });
}
