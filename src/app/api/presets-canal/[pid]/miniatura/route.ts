import { presetIdSchema } from "@/server/domain/project-input";
import { studioRoute } from "@/server/http/route";
import { presetMedia } from "@/server/services/media.service";

export function GET(request: Request, context: RouteContext<"/api/presets-canal/[pid]/miniatura">) {
  return studioRoute(request, false, async (studioId) => {
    const { pid } = await context.params;
    return presetMedia(request, studioId, presetIdSchema.parse(pid));
  });
}
