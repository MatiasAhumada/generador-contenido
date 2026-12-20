import { trashKeySchema, flagSchema } from "@/server/domain/project-input";
import { studioRoute } from "@/server/http/route";
import { getTrash, deleteTrash } from "@/server/services/project.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export function GET(request: Request, context: RouteContext<"/api/proyectos/papelera/[carpeta]">) {
  return studioRoute(request, false, async (studioId) => {
    const { carpeta } = await context.params;
    return jsonResponse(await getTrash(studioId, trashKeySchema.parse(carpeta)));
  });
}

export function DELETE(request: Request, context: RouteContext<"/api/proyectos/papelera/[carpeta]">) {
  return studioRoute(request, true, async (studioId) => {
    const { carpeta } = await context.params;
    const confirmar = flagSchema.parse(new URL(request.url).searchParams.get("confirmar") ?? undefined);
    return jsonResponse(await deleteTrash(studioId, confirmar, trashKeySchema.parse(carpeta)));
  });
}
