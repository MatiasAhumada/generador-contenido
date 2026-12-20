import { presetIdSchema } from "@/server/domain/project-input";
import { mediaKey } from "@/server/storage/media";
import { studioRoute, notFound } from "@/server/http/route";
import { presetMedia } from "@/server/services/media.service";

export function GET(request: Request, context: RouteContext<"/api/presets-canal/[pid]/fichero/[...archivo]">) {
  return studioRoute(request, false, async (studioId) => {
    const { pid, archivo } = await context.params;
    return presetMedia(request, studioId, presetIdSchema.parse(pid), mediaKey(archivo) ?? notFound());
  });
}
