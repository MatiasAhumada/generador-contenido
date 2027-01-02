import { z } from "zod";
import { jobId } from "@/server/domain/job";
import { jsonBody, studioRoute } from "@/server/http/route";
import { readJobProgress, resumeJob, requestCancellation } from "@/server/services/job.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

const jobChange = z.union([z.object({ estado: z.literal("pendiente") }).strict(), z.object({ estado: z.literal("cancelado") }), z.object({ cancelar: z.literal(true) })]);

export function GET(request: Request, context: RouteContext<"/api/trabajos/[tid]">) {
  return studioRoute(request, false, async (studioId) => {
    const { tid } = await context.params;
    return jsonResponse(await readJobProgress(studioId, jobId.parse(tid)));
  });
}

export function PATCH(request: Request, context: RouteContext<"/api/trabajos/[tid]">) {
  return studioRoute(request, true, async (studioId) => {
    const { tid } = await context.params;
    const change = await jsonBody(request, jobChange);
    if ("estado" in change && change.estado === "pendiente") {
      return jsonResponse(await resumeJob(studioId, jobId.parse(tid)));
    }
    return jsonResponse(await requestCancellation(studioId, jobId.parse(tid)));
  });
}
