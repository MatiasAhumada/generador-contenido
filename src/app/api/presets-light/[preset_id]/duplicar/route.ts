import { z } from "zod";
import { presetIdSchema, projectNameSchema } from "@/server/domain/project-input";
import { studioRoute, jsonBody } from "@/server/http/route";
import { duplicatePreset } from "@/server/services/preset.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export function POST(request: Request, context: RouteContext<"/api/presets-light/[preset_id]/duplicar">) {
  return studioRoute(request, true, async (studioId) => {
    const { preset_id } = await context.params;
    const input = await jsonBody(request, z.object({ nombre: projectNameSchema.optional() }), true);
    return jsonResponse(await duplicatePreset(studioId, presetIdSchema.parse(preset_id), input.nombre), 201);
  });
}
