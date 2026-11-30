import { z } from "zod";
import { jobId, viewJob } from "@/server/domain/job";
import { jsonBody, studioRoute } from "@/server/http/route";
import { jobInfo, requestCancellation } from "@/server/services/job.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

const cancelInput = z.union([z.object({ estado: z.literal("cancelado") }), z.object({ cancelar: z.literal(true) })]);

export function GET(request: Request, context: RouteContext<"/api/trabajos/[tid]">) {
  return studioRoute(request, false, async (studioId) => {
    const { tid } = await context.params;
    return jsonResponse(viewJob(await jobInfo(studioId, jobId.parse(tid))));
  });
}

export function PATCH(request: Request, context: RouteContext<"/api/trabajos/[tid]">) {
  return studioRoute(request, true, async (studioId) => {
    const { tid } = await context.params;
    await jsonBody(request, cancelInput);
    return jsonResponse(await requestCancellation(studioId, jobId.parse(tid)));
  });
}
