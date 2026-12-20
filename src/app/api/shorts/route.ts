import { shortRequestSchema } from "@/schemas/short.schema";
import { jsonBody, studioRoute } from "@/server/http/route";
import { createShort, shortsForStudio } from "@/server/services/short.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";
import { z } from "zod";

export function GET(request: Request) {
  return studioRoute(request, false, async (studioId) => {
    const page = z.coerce.number().int().min(0).max(100_000).parse(new URL(request.url).searchParams.get("pagina") ?? 0);
    return jsonResponse(await shortsForStudio(studioId, page));
  });
}

export function POST(request: Request) {
  return studioRoute(request, true, async (studioId) => jsonResponse(await createShort(studioId, await jsonBody(request, shortRequestSchema)), 201));
}
