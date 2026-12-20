import { slugSchema } from "@/server/domain/project-input";
import { jsonBody, studioRoute } from "@/server/http/route";
import { generateTab, tabInput } from "@/server/services/project-actions.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export function POST(request: Request, context: RouteContext<"/api/proyectos/[pid]/pestanas/[pestana]/generar">) {
  return studioRoute(request, true, async (studio) => {
    const { pid, pestana } = await context.params;
    const body = await jsonBody(request, tabInput, true);
    return jsonResponse(await generateTab(studio, slugSchema.parse(pid), pestana, body, request.headers.get("idempotency-key")), 202);
  });
}
