import { createJobInput, requestKey, singleStepInput, verticalStep } from "@/server/domain/job";
import { ApiError } from "@/server/errors/api-error";
import { jsonBody, studioRoute } from "@/server/http/route";
import { enqueueJob } from "@/server/services/job.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";
import { PIPELINE } from "@/constants/pipeline.constant";

export function POST(request: Request, context: RouteContext<"/api/proyectos/[pid]/pasos/[paso]/ejecutar">) {
  return studioRoute(request, true, async (studioId) => {
    const { pid, paso } = await context.params;
    const parsed = verticalStep.safeParse(paso);
    if (!parsed.success) throw new ApiError(400, "STAGE_NOT_AVAILABLE", "El paso solicitado no existe.");
    const body = await jsonBody(request, singleStepInput, true);
    const step = parsed.data;
    if (body.unidades?.length && !PIPELINE[step].hasUnits) throw new ApiError(400, "STAGE_HAS_NO_UNITS", "El paso no se genera por unidad.");
    const command = createJobInput.parse({ proyecto: pid, tipo: "step", opciones: {
      selected: [step], mode: "todo", overrides: { [step]: body.params ?? {} }, units: body.unidades,
      adjustment: { modelo: body.modelo, esfuerzo: body.esfuerzo },
    } });
    const key = requestKey.optional().parse(request.headers.get("idempotency-key") ?? undefined);
    return jsonResponse(await enqueueJob(studioId, command, key), 202);
  });
}
