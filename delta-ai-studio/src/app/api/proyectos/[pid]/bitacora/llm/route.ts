import { slugSchema } from "@/server/domain/project-input";
import { studioRoute } from "@/server/http/route";
import { projectJournal } from "@/server/services/accounting.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export function GET(request: Request, context: RouteContext<"/api/proyectos/[pid]/bitacora/llm">) {
  return studioRoute(request, false, async (studioId) => {
    const { pid } = await context.params;
    const document = await projectJournal(studioId, slugSchema.parse(pid), { limite: 1000 });
    if (new URL(request.url).searchParams.get("formato") === "md") {
      return new Response(document.eventos.map((entry) => JSON.stringify(entry)).join("\n"), { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
    }
    return jsonResponse(document);
  });
}
