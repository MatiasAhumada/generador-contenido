import { slugSchema } from "@/server/domain/project-input";
import { studioRoute } from "@/server/http/route";
import { tabStatus } from "@/server/services/project-actions.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export function GET(request: Request, context: RouteContext<"/api/proyectos/[pid]/pestanas/[pestana]">) {
  return studioRoute(request, false, async (studio) => {
    const { pid, pestana } = await context.params;
    return jsonResponse(await tabStatus(studio, slugSchema.parse(pid), pestana));
  });
}
