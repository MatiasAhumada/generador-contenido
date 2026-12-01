import { presetIdSchema } from "@/server/domain/project-input";
import { studioRoute } from "@/server/http/route";
import { transitionPreset } from "@/server/services/preset.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export function POST(request: Request, context: RouteContext<"/api/presets-canal/papelera/[pid]/restaurar">) {
  return studioRoute(request, true, async (studioId) => {
    const { pid } = await context.params;
    return jsonResponse(await transitionPreset(studioId, presetIdSchema.parse(pid), "restore"));
  });
}
