import { z } from "zod";
import { bodyText, jsonBody, route } from "@/server/http/route";
import { login } from "@/server/services/access.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

const loginSchema = z.object({
  password: z.string().min(1).max(1024),
  username: z.string().trim().min(1).max(150).optional(),
  _csrf: z.string().max(128).optional(),
  next: z.string().max(2000).optional(),
});

export function POST(request: Request) {
  return route(async () => {
    const form = request.headers.get("content-type")?.includes("application/x-www-form-urlencoded");
    let input;
    if (form) {
      input = loginSchema.parse(Object.fromEntries(new URLSearchParams(await bodyText(request))));
    } else {
      input = await jsonBody(request, loginSchema);
    }
    const { cookie, user, redirect } = await login(request, input);
    const response = jsonResponse({ ok: true, user, redirect });
    response.headers.set("Set-Cookie", cookie);
    if (form && !request.headers.get("accept")?.includes("application/json")) {
      response.headers.set("Location", redirect);
      return new Response(null, { status: 303, headers: response.headers });
    }
    return response;
  });
}
