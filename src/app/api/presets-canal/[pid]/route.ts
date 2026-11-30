import { presetIdSchema } from "@/server/domain/project-input";
import { jsonObjectSchema } from "@/server/domain/json";
import { studioRoute, jsonBody } from "@/server/http/route";
import { revisePreset, transitionPreset } from "@/server/services/preset.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export function PATCH(request: Request, context: RouteContext<"/api/presets-canal/[pid]">) {
  return studioRoute(request, true, async (studioId) => {
    const { pid } = await context.params;
    return jsonResponse(await revisePreset(studioId, presetIdSchema.parse(pid), await jsonBody(request, jsonObjectSchema)));
  });
}

export function DELETE(request: Request, context: RouteContext<"/api/presets-canal/[pid]">) {
  return studioRoute(request, true, async (studioId) => {
    const { pid } = await context.params;
    return jsonResponse(await transitionPreset(studioId, presetIdSchema.parse(pid), "trash"));
  });
}
