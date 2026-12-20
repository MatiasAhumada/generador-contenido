import { z } from "zod";
import { castId } from "@/schemas/cast.schema";
import { jsonBody, studioRoute } from "@/server/http/route";
import { analyzeCastMember } from "@/server/services/cast-analysis.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";
export function POST(request: Request, context: { params: Promise<{ pid: string }> }) {
  return studioRoute(request, true, async studio => {
    const { id } = await jsonBody(request, z.object({ id: castId }).strict());
    return jsonResponse({ referencia: await analyzeCastMember(studio, (await context.params).pid, id, AbortSignal.any([request.signal, AbortSignal.timeout(180_000)])) });
  });
}
