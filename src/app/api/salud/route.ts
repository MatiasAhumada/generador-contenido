import { access } from "node:fs/promises";
import { constants } from "node:fs";
import { STEP_KEYS } from "@/constants/pipeline.constant";
import { writeMode } from "@/server/config/cutover";
import { providerMode } from "@/server/config/worker";
import { ApiError } from "@/server/errors/api-error";
import { route } from "@/server/http/route";
import { authenticatedStudio } from "@/server/services/access.service";
import { studioOperations, workerReadiness } from "@/server/repository/operations.repository";
import { mediaRoot } from "@/server/storage/media";
import { r2State } from "@/server/storage/r2";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

async function mediaReady() {
  try {
    await access(mediaRoot(), constants.R_OK | constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

export function GET(request: Request) {
  return route(async () => {
    const { studioId, user } = await authenticatedStudio(request, false);
    if (user.role !== "admin") throw new ApiError(403, "OPERATIONS_ONLY", "El diagnóstico requiere acceso de operación.");
    const mode = providerMode();
    const [operation, workers, media] = await Promise.all([studioOperations(studioId), workerReadiness(mode), mediaReady()]);
    const r2 = r2State();
    return jsonResponse({ ok: workers > 0 && media && r2 !== "incompleto", base: "disponible", worker: workers > 0 ? "disponible" : "sin_latido",
      medios: media ? "disponible" : "sin_acceso", r2, escrituras: writeMode(), proyectos: operation.projects, trabajos_activos: operation.jobs,
      requieren_revision: operation.review, pasos: STEP_KEYS, pasos_cargados: true, simulado: mode === "fixture", fecha: new Date() });
  });
}
