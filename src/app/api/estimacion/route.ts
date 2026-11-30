import { getPrisma } from "@/lib/prisma";
import { jsonObjectSchema } from "@/server/domain/json";
import { jsonBody, studioRoute } from "@/server/http/route";
import { voiceRate } from "@/server/repository/accounting.repository";
import { studioEstimate } from "@/server/services/job.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export function POST(request: Request) {
  return studioRoute(request, false, async (studioId) => {
    const input = await jsonBody(request, jsonObjectSchema, true);
    return jsonResponse(studioEstimate(input, await voiceRate(getPrisma(), studioId)));
  });
}
