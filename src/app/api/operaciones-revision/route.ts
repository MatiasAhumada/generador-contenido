import { z } from "zod";
import { operatorRoute } from "@/server/http/route";
import { reviewOperations } from "@/server/services/operation-review.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export function GET(request: Request) {
  return operatorRoute(request, false, async (studioId) => {
    const project = z.string().trim().min(1).max(128).optional().parse(new URL(request.url).searchParams.get("proyecto") ?? undefined);
    return jsonResponse(await reviewOperations(studioId, project));
  });
}
