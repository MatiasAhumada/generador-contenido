import { slugSchema } from "@/server/domain/project-input";
import { jsonBody, studioRoute } from "@/server/http/route";
import { feedbackInput, projectFeedback } from "@/server/services/project-actions.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export function POST(request: Request, context: RouteContext<"/api/proyectos/[pid]/feedback">) {
  return studioRoute(request, true, async (studio) => {
    const { pid } = await context.params;
    const input = await jsonBody(request, feedbackInput);
    return jsonResponse(await projectFeedback(studio, slugSchema.parse(pid), input), 202);
  });
}
