import { studioRoute } from "@/server/http/route";
import { accountingLimit, globalCosts } from "@/server/services/accounting.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export function GET(request: Request) {
  return studioRoute(request, false, async (studioId) => {
    const limit = accountingLimit.parse(new URL(request.url).searchParams.get("limite") ?? 0);
    return jsonResponse(await globalCosts(studioId, limit, new URL(request.url).searchParams.getAll("proyecto")));
  });
}
