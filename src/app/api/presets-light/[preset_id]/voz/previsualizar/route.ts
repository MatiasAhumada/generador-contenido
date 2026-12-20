import { createJobInput, previewInput, requestKey } from "@/server/domain/job";
import { presetIdSchema } from "@/server/domain/project-input";
import { jsonBody, notFound, studioRoute } from "@/server/http/route";
import { previewProjectFor } from "@/server/repository/project.repository";
import { enqueueJob } from "@/server/services/job.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export function POST(request: Request, context: RouteContext<"/api/presets-light/[preset_id]/voz/previsualizar">) {
  return studioRoute(request, true, async (studioId) => {
    const { preset_id } = await context.params;
    const preset = presetIdSchema.parse(preset_id);
    const preview = await jsonBody(request, previewInput, true);
    const project = await previewProjectFor(studioId, preset);
    if (!project) notFound();
    const command = createJobInput.parse({ proyecto: project, tipo: "preview", opciones: { preset, preview } });
    const key = requestKey.optional().parse(request.headers.get("idempotency-key") ?? undefined);
    return jsonResponse(await enqueueJob(studioId, command, key), 202);
  });
}
