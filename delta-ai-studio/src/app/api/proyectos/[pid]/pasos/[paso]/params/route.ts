import { slugSchema } from "@/server/domain/project-input";
import { stepKeySchema } from "@/constants/pipeline.constant";
import { jsonObjectSchema } from "@/server/domain/json";
import { studioRoute, jsonBody } from "@/server/http/route";
import { editStep } from "@/server/services/project.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export function PUT(request: Request, context: RouteContext<"/api/proyectos/[pid]/pasos/[paso]/params">) {
  return studioRoute(request, true, async (studioId) => {
    const { pid, paso } = await context.params;
    const patch = await jsonBody(request, jsonObjectSchema);
    return jsonResponse(await editStep(studioId, slugSchema.parse(pid), stepKeySchema.parse(paso), patch));
  });
}
