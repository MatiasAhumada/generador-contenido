import { flagSchema } from "@/server/domain/project-input";
import { studioRoute } from "@/server/http/route";
import { getTrash, deleteTrash } from "@/server/services/project.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export function GET(request: Request) {
  return studioRoute(request, false, async (studioId) => {
    return jsonResponse(await getTrash(studioId));
  });
}

export function DELETE(request: Request) {
  return studioRoute(request, true, async (studioId) => {
    const confirmar = flagSchema.parse(new URL(request.url).searchParams.get("confirmar") ?? undefined);
    return jsonResponse(await deleteTrash(studioId, confirmar));
  });
}
