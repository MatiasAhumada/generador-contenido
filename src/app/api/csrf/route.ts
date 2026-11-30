import { route } from "@/server/http/route";
import { issueCsrf } from "@/server/services/access.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export function GET(request: Request) {
  return route(async () => {
    const { csrfToken, cookie } = await issueCsrf(request);
    const response = jsonResponse({ csrfToken });
    if (cookie) response.headers.set("Set-Cookie", cookie);
    return response;
  });
}
