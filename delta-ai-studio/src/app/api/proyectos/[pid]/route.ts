import { z } from "zod";
import { slugSchema, projectNameSchema } from "@/server/domain/project-input";
import { studioRoute, jsonBody } from "@/server/http/route";
import { getProject, renameProject, trashProject } from "@/server/services/project.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export function GET(request: Request, context: RouteContext<"/api/proyectos/[pid]">) {
  return studioRoute(request, false, async (studioId) => {
    const { pid } = await context.params;
    return jsonResponse(await getProject(studioId, slugSchema.parse(pid)));
  });
}

export function PUT(request: Request, context: RouteContext<"/api/proyectos/[pid]">) {
  return studioRoute(request, true, async (studioId) => {
    const { pid } = await context.params;
    const { nombre } = await jsonBody(request, z.object({ nombre: projectNameSchema }));
    return jsonResponse(await renameProject(studioId, slugSchema.parse(pid), nombre));
  });
}

export function DELETE(request: Request, context: RouteContext<"/api/proyectos/[pid]">) {
  return studioRoute(request, true, async (studioId) => {
    const { pid } = await context.params;
    return jsonResponse(await trashProject(studioId, slugSchema.parse(pid)));
  });
}
