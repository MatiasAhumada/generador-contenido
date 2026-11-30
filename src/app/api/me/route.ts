import { route } from "@/server/http/route";
import { authenticatedStudio, publicUser } from "@/server/services/access.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export function GET(request: Request) {
  return route(async () => {
    const session = await authenticatedStudio(request, false);
    return jsonResponse({ ok: true, user: publicUser(session.user), loggedInAt: session.loggedInAt });
  });
}
