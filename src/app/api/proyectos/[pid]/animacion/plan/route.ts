import { slugSchema } from "@/server/domain/project-input";
import { jsonBody, studioRoute } from "@/server/http/route";
import { motionEdit, saveMotionPlan } from "@/server/services/motion-plan.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export function PUT(request: Request, context: RouteContext<"/api/proyectos/[pid]/animacion/plan">) {
  return studioRoute(request, true, async (studio) => {
    const { pid } = await context.params;
    return jsonResponse(await saveMotionPlan(studio, slugSchema.parse(pid), await jsonBody(request, motionEdit)));
  });
}
