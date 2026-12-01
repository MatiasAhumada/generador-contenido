import { API_ERRORS } from "@/constants/api-errors.constant";
import { ApiError } from "@/server/errors/api-error";
import { checkDatabaseConnection } from "@/server/repository/health.repository";

interface HealthStatus {
  ok: true;
  service: string;
  database: "up";
}

const READY_STATUS: HealthStatus = {
  ok: true,
  service: "delta-ai-studio",
  database: "up",
};

export async function getHealthStatus(): Promise<HealthStatus> {
  try {
    await checkDatabaseConnection();
  } catch (error) {
    const { status, code, message } = API_ERRORS.databaseUnavailable;
    throw new ApiError(status, code, message, { cause: error });
  }

  return READY_STATUS;
}
