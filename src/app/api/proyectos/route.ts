import { projectRequestSchema } from "@/server/domain/project-input";
import { studioRoute, jsonBody } from "@/server/http/route";
import { getProjects, createProject } from "@/server/services/project.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export function GET(request: Request) {
  return studioRoute(request, false, async (studioId) => {
    return jsonResponse(await getProjects(studioId));
  });
}

export function POST(request: Request) {
  return studioRoute(request, true, async (studioId) => {
    return jsonResponse(await createProject(studioId, await jsonBody(request, projectRequestSchema)), 201);
  });
}
