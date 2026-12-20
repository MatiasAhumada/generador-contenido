import { jsonObjectSchema } from "@/server/domain/json";
import { studioRoute, jsonBody } from "@/server/http/route";
import { recipes, saveRecipe } from "@/server/services/recipe.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export function GET(request: Request) {
  return studioRoute(request, false, async (studioId) => {
    return jsonResponse(await recipes(studioId));
  });
}

export function POST(request: Request) {
  return studioRoute(request, true, async (studioId) => {
    return jsonResponse(await saveRecipe(studioId, await jsonBody(request, jsonObjectSchema)));
  });
}
