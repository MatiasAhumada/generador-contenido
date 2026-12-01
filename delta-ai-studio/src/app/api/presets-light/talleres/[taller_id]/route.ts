import { slugSchema } from "@/server/domain/project-input";
import { studioRoute } from "@/server/http/route";
import { discardWorkshop } from "@/server/services/project.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export function DELETE(request: Request, context: RouteContext<"/api/presets-light/talleres/[taller_id]">) {
  return studioRoute(request, true, async (studioId) => {
    const { taller_id } = await context.params;
    return jsonResponse(await discardWorkshop(studioId, slugSchema.parse(taller_id)));
  });
}
