import { jobId } from "@/server/domain/job";
import { jobStream } from "@/server/http/events";
import { studioRoute } from "@/server/http/route";

export function GET(request: Request, context: RouteContext<"/api/trabajos/[tid]/eventos">) {
  return studioRoute(request, false, async (studioId) => {
    const { tid } = await context.params;
    return jobStream(request, studioId, jobId.parse(tid));
  });
}
