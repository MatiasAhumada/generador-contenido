import { characterDirection } from "@/schemas/character-preview.schema";
import { jsonBody, studioRoute } from "@/server/http/route";
import { characterPreviewResponse, prepareCharacterPreview } from "@/server/services/character-preview.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export function POST(request: Request, context: { params: Promise<{ pid: string }> }) {
  return studioRoute(request, true, async (studio) => { const { pid } = await context.params; return jsonResponse(await prepareCharacterPreview(request, studio, pid, await jsonBody(request, characterDirection))); });
}
export function GET(request: Request, context: { params: Promise<{ pid: string }> }) {
  return studioRoute(request, false, async (studio) => { const { pid } = await context.params; return characterPreviewResponse(request, studio, pid); });
}
