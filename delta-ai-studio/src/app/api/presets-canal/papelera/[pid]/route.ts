import { presetIdSchema, flagSchema } from "@/server/domain/project-input";
import { studioRoute } from "@/server/http/route";
import { transitionPreset } from "@/server/services/preset.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export function GET(request: Request, context: RouteContext<"/api/presets-canal/papelera/[pid]">) {
  return studioRoute(request, false, async (studioId) => {
    const { pid } = await context.params;
    return jsonResponse(await transitionPreset(studioId, presetIdSchema.parse(pid), "inspect"));
  });
}

export function DELETE(request: Request, context: RouteContext<"/api/presets-canal/papelera/[pid]">) {
  return studioRoute(request, true, async (studioId) => {
    const { pid } = await context.params;
    const confirmar = flagSchema.parse(new URL(request.url).searchParams.get("confirmar") ?? undefined);
    return jsonResponse(await transitionPreset(studioId, presetIdSchema.parse(pid), "delete", confirmar));
  });
}
