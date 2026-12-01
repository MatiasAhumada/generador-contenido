import { studioRoute } from "@/server/http/route";
import { statisticQuery, statistics } from "@/server/services/statistics.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export function GET(request: Request) {
  return studioRoute(request, false, async (studio) => {
    const query = new URL(request.url).searchParams;
    const input = statisticQuery.parse({ paso: query.get("paso") || undefined, tamano: query.get("tamano") || undefined });
    return jsonResponse(await statistics(studio, input));
  });
}
