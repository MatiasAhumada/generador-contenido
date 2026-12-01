import { z } from "zod";
import { slugSchema, projectNameSchema } from "@/server/domain/project-input";
import { stepKeySchema } from "@/constants/pipeline.constant";
import { studioRoute, jsonBody } from "@/server/http/route";
import { duplicateProject } from "@/server/services/project.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export function POST(request: Request, context: RouteContext<"/api/proyectos/[pid]/duplicar">) {
  return studioRoute(request, true, async (studioId) => {
    const { pid } = await context.params;
    const input = await jsonBody(request, z.object({ nombre: projectNameSchema.optional(), desde: stepKeySchema.optional() }), true);
    return jsonResponse(await duplicateProject(studioId, slugSchema.parse(pid), input.nombre, input.desde), 201);
  });
}
