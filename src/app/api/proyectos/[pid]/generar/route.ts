import { chainInput, createJobInput, requestKey } from "@/server/domain/job";
import { jsonBody, studioRoute } from "@/server/http/route";
import { chainSteps, enqueueJob, planJob } from "@/server/services/job.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

function chain(pid: string, input: import("zod").z.output<typeof chainInput>) {
  return createJobInput.parse({ proyecto: pid, tipo: "pipeline", opciones: {
    selected: chainSteps(input), mode: input.modo, overrides: input.params,
    adjustment: { modelo: input.modelo, esfuerzo: input.esfuerzo },
  } });
}

export function GET(request: Request, context: RouteContext<"/api/proyectos/[pid]/generar">) {
  return studioRoute(request, false, async (studioId) => {
    const { pid } = await context.params;
    const query = new URL(request.url).searchParams;
    const tabs = query.get("pestanas")?.split(",").map((tab) => tab.trim()).filter(Boolean);
    const config = chainInput.parse({ tanda: query.get("tanda") || undefined, modo: query.get("modo") || undefined, pestanas: tabs });
    return jsonResponse(await planJob(studioId, chain(pid, config)));
  });
}

export function POST(request: Request, context: RouteContext<"/api/proyectos/[pid]/generar">) {
  return studioRoute(request, true, async (studioId) => {
    const { pid } = await context.params;
    const body = await jsonBody(request, chainInput, true);
    const key = requestKey.optional().parse(request.headers.get("idempotency-key") ?? undefined);
    return jsonResponse(await enqueueJob(studioId, chain(pid, body), key), 202);
  });
}
