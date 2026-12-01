import { createJobInput, voiceDesignInput, requestKey } from "@/server/domain/job";
import { jsonBody, studioRoute } from "@/server/http/route";
import { enqueueJob } from "@/server/services/job.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export function POST(request: Request, context: RouteContext<"/api/proyectos/[pid]/voz/describir">) {
  return studioRoute(request, true, async (studioId) => {
    const { pid } = await context.params;
    const input = await jsonBody(request, voiceDesignInput, true);
    const command = createJobInput.parse({ proyecto: pid, tipo: "voice-design", opciones: { note: input.encargo, voiceLanguage: input.idioma, adjustment: { modelo: input.modelo, esfuerzo: input.esfuerzo } } });
    const key = requestKey.optional().parse(request.headers.get("idempotency-key") ?? undefined);
    return jsonResponse(await enqueueJob(studioId, command, key), 202);
  });
}
