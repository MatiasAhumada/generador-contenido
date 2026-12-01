import { presetIdSchema } from "@/server/domain/project-input";
import { jsonObjectSchema } from "@/server/domain/json";
import { studioRoute, jsonBody } from "@/server/http/route";
import { revisePreset, trashLightPreset } from "@/server/services/preset.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export function PUT(request: Request, context: RouteContext<"/api/presets-light/[preset_id]">) {
  return studioRoute(request, true, async (studioId) => {
    const { preset_id } = await context.params;
    return jsonResponse(await revisePreset(studioId, presetIdSchema.parse(preset_id), await jsonBody(request, jsonObjectSchema), true));
  });
}

export function DELETE(request: Request, context: RouteContext<"/api/presets-light/[preset_id]">) {
  return studioRoute(request, true, async (studioId) => {
    const { preset_id } = await context.params;
    return jsonResponse(await trashLightPreset(studioId, presetIdSchema.parse(preset_id)));
  });
}
