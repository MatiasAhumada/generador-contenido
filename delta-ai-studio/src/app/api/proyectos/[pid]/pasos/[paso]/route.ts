import { slugSchema } from "@/server/domain/project-input";
import { stepKeySchema } from "@/constants/pipeline.constant";
import { studioRoute } from "@/server/http/route";
import { getSteps } from "@/server/services/project.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export function GET(request: Request, context: RouteContext<"/api/proyectos/[pid]/pasos/[paso]">) {
  return studioRoute(request, false, async (studioId) => {
    const { pid, paso } = await context.params;
    return jsonResponse(await getSteps(studioId, slugSchema.parse(pid), stepKeySchema.parse(paso)));
  });
}
