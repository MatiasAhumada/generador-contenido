import { getHealthStatus } from "@/server/services/health.service";
import { apiErrorResponse, jsonResponse } from "@/utils/handlers/apiError.handler";

export const runtime = "nodejs";

export async function GET(): Promise<Response> {
  try {
    return jsonResponse(await getHealthStatus());
  } catch (error) {
    return apiErrorResponse(error);
  }
}
