import { z } from "zod";
import { studioRoute } from "@/server/http/route";
import { moodboardMedia } from "@/server/services/media.service";

type Context = RouteContext<"/api/moodboard/[...asset]">;

function serve(request: Request, context: Context) {
  return studioRoute(request, false, async (studioId) => {
    const { asset } = await context.params;
    if (asset.length !== 3) return new Response(null, { status: 404 });
    const key = z.string().regex(/^[a-f0-9]{64}$/).parse(asset[0]);
    const origin = z.enum(["banco", "propuesta"]).parse(asset[1]);
    const axis = z.enum(["cara.webp", "cuerpos.webp", "interior.webp", "exterior.webp", "objeto.webp", "diagrama.webp"]).parse(asset[2]);
    const mini = z.enum(["0", "1"]).default("0").parse(new URL(request.url).searchParams.get("mini") ?? undefined) === "1";
    return moodboardMedia(request, studioId, key, origin, axis, mini);
  });
}

export function GET(request: Request, context: Context) {
  return serve(request, context);
}

export function HEAD(request: Request, context: Context) {
  return serve(request, context);
}
