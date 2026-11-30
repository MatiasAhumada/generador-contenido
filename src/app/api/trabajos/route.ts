import { createJobInput, requestKey } from "@/server/domain/job";
import { flagSchema, slugSchema } from "@/server/domain/project-input";
import { jsonBody, studioRoute } from "@/server/http/route";
import { enqueueJob, jobsForStudio } from "@/server/services/job.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export function GET(request: Request) {
  return studioRoute(request, false, async (studioId) => {
    const query = new URL(request.url).searchParams;
    const project = slugSchema.optional().parse(query.get("proyecto") ?? undefined);
    const active = flagSchema.parse(query.get("activos") ?? undefined);
    return jsonResponse(await jobsForStudio(studioId, project, active));
  });
}

export function POST(request: Request) {
  return studioRoute(request, true, async (studioId) => {
    const command = await jsonBody(request, createJobInput);
    const key = requestKey.optional().parse(request.headers.get("idempotency-key") ?? undefined);
    return jsonResponse(await enqueueJob(studioId, command, key), 202);
  });
}
