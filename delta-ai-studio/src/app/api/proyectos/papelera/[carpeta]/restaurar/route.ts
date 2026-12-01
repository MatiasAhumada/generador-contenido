import { trashKeySchema } from "@/server/domain/project-input";
import { studioRoute } from "@/server/http/route";
import { restoreProject } from "@/server/services/project.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export function POST(request: Request, context: RouteContext<"/api/proyectos/papelera/[carpeta]/restaurar">) {
  return studioRoute(request, true, async (studioId) => {
    const { carpeta } = await context.params;
    return jsonResponse(await restoreProject(studioId, trashKeySchema.parse(carpeta)));
  });
}
