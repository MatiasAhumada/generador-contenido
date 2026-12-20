import { z } from "zod";
import { slugSchema } from "@/server/domain/project-input";
import { jsonBody, studioRoute } from "@/server/http/route";
import { motionPreviewResponse, prepareMotionPreview } from "@/server/services/motion-preview.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

const selected = z.object({ escena: z.union([z.literal("inicio"), z.string().regex(/^S\d{3}$/)]) });
export function POST(request: Request, context: RouteContext<"/api/proyectos/[pid]/animacion/prueba">) {
  return studioRoute(request, true, async (studio) => {
    const { pid } = await context.params;
    const input = await jsonBody(request, selected);
    return jsonResponse(await prepareMotionPreview(request, studio, slugSchema.parse(pid), input.escena));
  });
}
export function GET(request: Request, context: RouteContext<"/api/proyectos/[pid]/animacion/prueba">) {
  return studioRoute(request, false, async (studio) => {
    const { pid } = await context.params;
    const input = selected.parse({ escena: new URL(request.url).searchParams.get("escena") });
    return motionPreviewResponse(request, studio, slugSchema.parse(pid), input.escena);
  });
}
