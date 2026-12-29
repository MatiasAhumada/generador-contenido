import { assertPurchase } from "@/server/domain/production-spending";
import { ApiError } from "@/server/errors/api-error";
import { StageFailure } from "@/server/errors/job-errors";
import type { ProjectDetails } from "@/server/repository/project.repository";

export function authorizeVisualPurchase(project: ProjectDetails, signature: string) {
  try {
    assertPurchase(project, signature, "assets");
  } catch (error) {
    if (error instanceof StageFailure) throw new ApiError(409, error.code, error.message);
    throw error;
  }
}
