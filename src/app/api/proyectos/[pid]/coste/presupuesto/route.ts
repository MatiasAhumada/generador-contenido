import { jsonObjectSchema } from "@/server/domain/json";
import { slugSchema } from "@/server/domain/project-input";
import { jsonBody, studioRoute } from "@/server/http/route";
import { assignBudget } from "@/server/services/accounting.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export function PUT(request: Request, context: RouteContext<"/api/proyectos/[pid]/coste/presupuesto">) {
  return studioRoute(request, true, async (studioId) => {
    const { pid } = await context.params;
    const body = await jsonBody(request, jsonObjectSchema);
    return jsonResponse(await assignBudget(studioId, slugSchema.parse(pid), body));
  });
}
