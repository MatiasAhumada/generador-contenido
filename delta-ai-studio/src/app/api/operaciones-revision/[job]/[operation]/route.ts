import { z } from "zod";
import { jsonBody, operatorRoute } from "@/server/http/route";
import { operationResolutionInput, operationState, resolveOperation } from "@/server/services/operation-review.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

const jobId = z.uuid();
const operationKey = z.string().trim().min(1).max(256);

export async function GET(request: Request, context: RouteContext<"/api/operaciones-revision/[job]/[operation]">) {
  return operatorRoute(request, false, async (studioId) => {
    const params = await context.params;
    return jsonResponse(await operationState(studioId, jobId.parse(params.job), operationKey.parse(params.operation)));
  });
}

export async function PATCH(request: Request, context: RouteContext<"/api/operaciones-revision/[job]/[operation]">) {
  return operatorRoute(request, true, async (studioId, userId) => {
    const params = await context.params;
    const input = await jsonBody(request, operationResolutionInput);
    return jsonResponse(await resolveOperation(studioId, jobId.parse(params.job), operationKey.parse(params.operation), userId, input));
  });
}
