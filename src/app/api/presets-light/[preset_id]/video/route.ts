import { presetIdSchema, projectRequestSchema } from "@/server/domain/project-input";
import { studioRoute, jsonBody } from "@/server/http/route";
import { createProject } from "@/server/services/project.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export function POST(request: Request, context: RouteContext<"/api/presets-light/[preset_id]/video">) {
  return studioRoute(request, true, async (studioId) => {
    const { preset_id } = await context.params;
    const input = await jsonBody(request, projectRequestSchema);
    return jsonResponse(await createProject(studioId, input, presetIdSchema.parse(preset_id)), 201);
  });
}
