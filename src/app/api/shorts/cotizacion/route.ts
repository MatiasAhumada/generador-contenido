import { composerTarget } from "@/schemas/composer.schema";
import { jsonBody, studioRoute } from "@/server/http/route";
import { estimateCreation } from "@/server/services/composer.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export function POST(request: Request) {
  return studioRoute(request, true, async studio =>
    jsonResponse(await estimateCreation(studio, await jsonBody(request, composerTarget), request.signal)));
}
