import { slugSchema, presetIdSchema, flagSchema } from "@/server/domain/project-input";
import { studioRoute } from "@/server/http/route";
import { applyPreset } from "@/server/services/project.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export function POST(request: Request, context: RouteContext<"/api/proyectos/[pid]/presets-canal/[preset_id]/aplicar">) {
  return studioRoute(request, true, async (studioId) => {
    const { pid, preset_id } = await context.params;
    const scope = flagSchema.parse(new URL(request.url).searchParams.get("solo_produccion") ?? undefined);
    return jsonResponse(await applyPreset(studioId, slugSchema.parse(pid), presetIdSchema.parse(preset_id), scope));
  });
}
