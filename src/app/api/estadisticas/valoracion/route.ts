import { jsonBody, studioRoute } from "@/server/http/route";
import { rateAdjustment, ratingInput } from "@/server/services/statistics.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export function POST(request: Request) {
  return studioRoute(request, true, async (studio) => jsonResponse(await rateAdjustment(studio, await jsonBody(request, ratingInput))));
}
