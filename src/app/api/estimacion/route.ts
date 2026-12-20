import { jsonObjectSchema } from "@/server/domain/json";
import { jsonBody, studioRoute } from "@/server/http/route";
import { studioEstimate } from "@/server/services/job.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export function POST(request: Request) {
  return studioRoute(request, false, async () => {
    const input = await jsonBody(request, jsonObjectSchema, true);
    return jsonResponse(studioEstimate(input));
  });
}
