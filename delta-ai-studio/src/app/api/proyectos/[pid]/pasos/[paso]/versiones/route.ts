import { slugSchema, flagSchema } from "@/server/domain/project-input";
import { stepKeySchema } from "@/constants/pipeline.constant";
import { studioRoute } from "@/server/http/route";
import { listVersions } from "@/server/services/project.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export function GET(request: Request, context: RouteContext<"/api/proyectos/[pid]/pasos/[paso]/versiones">) {
  return studioRoute(request, false, async (studioId) => {
    const { pid, paso } = await context.params;
    const detalle = flagSchema.parse(new URL(request.url).searchParams.get("detalle") ?? undefined);
    return jsonResponse(await listVersions(studioId, slugSchema.parse(pid), stepKeySchema.parse(paso), detalle));
  });
}
