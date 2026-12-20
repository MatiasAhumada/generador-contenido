import { slugSchema } from "@/server/domain/project-input";
import { studioRoute } from "@/server/http/route";
import { getSteps } from "@/server/services/project.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export function GET(request: Request, context: RouteContext<"/api/proyectos/[pid]/pasos">) {
  return studioRoute(request, false, async (studioId) => {
    const { pid } = await context.params;
    return jsonResponse(await getSteps(studioId, slugSchema.parse(pid)));
  });
}
