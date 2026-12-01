import { slugSchema } from "@/server/domain/project-input";
import { studioRoute } from "@/server/http/route";
import { exportResponse } from "@/server/services/export.service";
import { exportId } from "@/server/storage/exports";

export function GET(request: Request, context: RouteContext<"/api/proyectos/[pid]/exportacion/[exportacion]">) {
  return studioRoute(request, false, async (studioId) => {
    const { pid, exportacion } = await context.params;
    return exportResponse(request, studioId, slugSchema.parse(pid), exportId.parse(exportacion));
  });
}

export const HEAD = GET;
