import { studioRoute } from "@/server/http/route";
import { analyzeSavedReference } from "@/server/services/visual-reference.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export function POST(request: Request, context: { params: Promise<{ pid: string }> }) {
  return studioRoute(request, true, async (studio) => {
    const { pid } = await context.params;
    return jsonResponse({ referencia: await analyzeSavedReference(studio, pid, AbortSignal.any([request.signal, AbortSignal.timeout(180_000)])) });
  });
}
