import { presetIdSchema } from "@/server/domain/project-input";
import { studioRoute } from "@/server/http/route";
import { removeRecipe } from "@/server/services/recipe.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export function DELETE(request: Request, context: RouteContext<"/api/recetas/[rid]">) {
  return studioRoute(request, true, async (studioId) => {
    const { rid } = await context.params;
    return jsonResponse(await removeRecipe(studioId, presetIdSchema.parse(rid)));
  });
}
