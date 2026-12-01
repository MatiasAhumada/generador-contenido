import { streamEvents } from "@/server/http/events";
import { slugSchema } from "@/server/domain/project-input";
import { studioRoute } from "@/server/http/route";
import { projectCosts } from "@/server/services/accounting.service";

export function GET(request: Request, context: RouteContext<"/api/proyectos/[pid]/coste/flujo">) {
  return studioRoute(request, false, async (studioId) => {
    const { pid } = await context.params;
    const key = slugSchema.parse(pid);
    await projectCosts(studioId, key);
    let last = "";
    return streamEvents(request, studioId, async () => {
      const payload = JSON.stringify(await projectCosts(studioId, key));
      if (last === payload) return { frames: [] };
      last = payload;
      return { frames: [`event: coste\ndata: ${payload}\n\n`] };
    }, 1000);
  });
}
