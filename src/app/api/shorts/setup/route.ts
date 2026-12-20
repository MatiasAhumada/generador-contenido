import { connectionActionSchema } from "@/schemas/connection.schema";
import { jsonBody, studioRoute } from "@/server/http/route";
import { changeShortSetup, shortSetup } from "@/server/services/short-setup.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export const runtime = "nodejs";

export function GET(request: Request) {
  return studioRoute(request, false, async (studioId) => jsonResponse(await shortSetup(studioId)));
}

export function POST(request: Request) {
  return studioRoute(request, true, async (studioId) => jsonResponse(await changeShortSetup(studioId, await jsonBody(request, connectionActionSchema), request.signal)));
}
