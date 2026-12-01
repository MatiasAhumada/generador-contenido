import { jobId } from "@/server/domain/job";
import { studioRoute } from "@/server/http/route";
import { requestCancellation } from "@/server/services/job.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export function POST(request: Request, context: RouteContext<"/api/trabajos/[tid]/cancelar">) {
  return studioRoute(request, true, async (studioId) => {
    const { tid } = await context.params;
    return jsonResponse(await requestCancellation(studioId, jobId.parse(tid)));
  });
}
