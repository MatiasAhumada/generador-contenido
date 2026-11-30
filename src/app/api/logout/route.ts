import { bodyText, route } from "@/server/http/route";
import { logout } from "@/server/services/access.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

const LOGIN_PATH = "/login";

export function POST(request: Request) {
  return route(async () => {
    const form = request.headers.get("content-type")?.includes("application/x-www-form-urlencoded");
    let submitted: string | undefined;
    if (form) submitted = new URLSearchParams(await bodyText(request)).get("_csrf") ?? undefined;
    const cookie = await logout(request, submitted);
    const response = jsonResponse({ ok: true, redirect: LOGIN_PATH });
    response.headers.set("Set-Cookie", cookie);
    if (!request.headers.get("accept")?.includes("application/json")) {
      response.headers.set("Location", LOGIN_PATH);
      return new Response(null, { status: 303, headers: response.headers });
    }
    return response;
  });
}
