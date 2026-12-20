import { slugSchema } from "@/server/domain/project-input";
import { studioRoute } from "@/server/http/route";
import { exportHistory } from "@/server/services/export.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export function GET(request: Request, context: RouteContext<"/api/proyectos/[pid]/exportaciones">) {
  return studioRoute(request, false, async (studio) => {
    const { pid } = await context.params;
    return jsonResponse(await exportHistory(studio, slugSchema.parse(pid)));
  });
}
