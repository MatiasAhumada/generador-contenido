import { authenticatedStudio } from "@/server/services/access.service";
import { route } from "@/server/http/route";

export function GET(request: Request) {
  return route(async () => {
    const { user } = await authenticatedStudio(request, false);
    return new Response(null, { headers: { "Cache-Control": "no-store", "X-Studio-User": encodeURIComponent(user.username) } });
  });
}
