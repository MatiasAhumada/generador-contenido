import { slugSchema } from "@/server/domain/project-input";
import { studioRoute } from "@/server/http/route";
import { projectCosts } from "@/server/services/accounting.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export function GET(request: Request, context: RouteContext<"/api/proyectos/[pid]/coste/por-paso">) {
  return studioRoute(request, false, async (studioId) => {
    const { pid } = await context.params;
    const summary = await projectCosts(studioId, slugSchema.parse(pid));
    return jsonResponse({ ...summary, pasos: summary.por_paso });
  });
}
