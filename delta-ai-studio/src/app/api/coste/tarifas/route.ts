import { jsonObjectSchema } from "@/server/domain/json";
import { jsonBody, studioRoute } from "@/server/http/route";
import { editTariffs, tariffs } from "@/server/services/accounting.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export function GET(request: Request) {
  return studioRoute(request, false, async (studioId) => jsonResponse(await tariffs(studioId)));
}
export function PUT(request: Request) {
  return studioRoute(request, true, async (studioId) => jsonResponse(await editTariffs(studioId, await jsonBody(request, jsonObjectSchema))));
}
