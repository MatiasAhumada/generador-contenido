import { z } from "zod";
import { slugSchema, positiveVersionSchema } from "@/server/domain/project-input";
import { stepKeySchema } from "@/constants/pipeline.constant";
import { studioRoute, jsonBody } from "@/server/http/route";
import { revertStep } from "@/server/services/project.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export function POST(request: Request, context: RouteContext<"/api/proyectos/[pid]/pasos/[paso]/revertir">) {
  return studioRoute(request, true, async (studioId) => {
    const { pid, paso } = await context.params;
    const { version } = await jsonBody(request, z.object({ version: positiveVersionSchema }));
    return jsonResponse(await revertStep(studioId, slugSchema.parse(pid), stepKeySchema.parse(paso), version));
  });
}
