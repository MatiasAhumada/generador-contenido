import { castFrameRequest } from "@/schemas/cast.schema";
import { jsonBody, studioRoute } from "@/server/http/route";
import { enqueueJob } from "@/server/services/job.service";
import { createJobInput, requestKey } from "@/server/domain/job";
import { jsonResponse } from "@/utils/handlers/apiError.handler";
export function POST(request: Request, context: { params: Promise<{ pid: string }> }) {
  return studioRoute(request, true, async studio => {
    const input = await jsonBody(request, castFrameRequest);
    const command = createJobInput.parse({ proyecto: (await context.params).pid, tipo: "cast-frame", opciones: { visual: { ...input, independiente: true } } });
    return jsonResponse(await enqueueJob(studio, command, requestKey.optional().parse(request.headers.get("idempotency-key") ?? undefined)), 202);
  });
}
