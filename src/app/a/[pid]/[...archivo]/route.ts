import { slugSchema } from "@/server/domain/project-input";
import { mediaKey } from "@/server/storage/media";
import { studioRoute, notFound } from "@/server/http/route";
import { projectMedia } from "@/server/services/media.service";

export function GET(request: Request, context: RouteContext<"/a/[pid]/[...archivo]">) {
  return studioRoute(request, false, async (studioId) => {
    const { pid, archivo } = await context.params;
    return projectMedia(request, studioId, slugSchema.parse(pid), mediaKey(archivo) ?? notFound());
  });
}
