import { slugSchema } from "@/server/domain/project-input";
import { studioRoute } from "@/server/http/route";
import { costFilter, projectJournal } from "@/server/services/accounting.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export function GET(request: Request, context: RouteContext<"/api/proyectos/[pid]/bitacora">) {
  return studioRoute(request, false, async (studioId) => {
    const { pid } = await context.params;
    const query = costFilter.parse(Object.fromEntries(new URL(request.url).searchParams));
    return jsonResponse(await projectJournal(studioId, slugSchema.parse(pid), query));
  });
}
