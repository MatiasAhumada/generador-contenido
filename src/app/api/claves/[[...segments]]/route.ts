import { z } from "zod";
import { jsonObjectSchema } from "@/server/domain/json";
import { jsonBody, notFound, studioRoute } from "@/server/http/route";
import { cliAccounts, cliAction, cliStatus } from "@/server/services/cli-account.service";
import { checkProviders, editProviderKeys, providerStatus } from "@/server/services/provider.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

type Context = RouteContext<"/api/claves/[[...segments]]">;

export function GET(request: Request, context: Context) {
  return studioRoute(request, false, async (studio) => {
    const segments = (await context.params).segments ?? [];
    if (!segments.length) return jsonResponse({ ...(await providerStatus(studio)), imagen: { proveedor: "openrouter" },
      claude_cli: await cliAccounts(studio, request.signal) });
    if (segments.length === 1 && segments[0] === "cli") return jsonResponse(await cliAccounts(studio, request.signal));
    notFound();
  });
}

export function PUT(request: Request, context: Context) {
  return studioRoute(request, true, async (studio) => {
    if ((await context.params).segments?.length) notFound();
    return jsonResponse(await editProviderKeys(studio, await jsonBody(request, jsonObjectSchema)));
  });
}

function action(request: Request, context: Context) {
  return studioRoute(request, true, async (studio) => {
    const segments = (await context.params).segments ?? [];
    if (request.method === "POST" && segments.length === 1 && segments[0] === "probar") {
      const input = await jsonBody(request, z.object({ codex: z.boolean().optional(), claude: z.boolean().optional() }), true);
      const pruebas: { proveedor: string; estado: string; simulado: boolean }[] = await checkProviders(studio, request.signal);
      if (input.codex ?? input.claude ?? false) pruebas.push(await cliStatus(studio, request.signal));
      return jsonResponse({ pruebas, resumen: pruebas.map((item) => `${item.proveedor} ${item.estado}`).join("\n"),
        todo_bien: pruebas.every((item) => ["ok", "sin_clave"].includes(item.estado)) });
    }
    if (segments.length !== 3 || segments[0] !== "cli") notFound();
    return jsonResponse(await cliAction(studio, segments[1], segments[2], request.method, request.signal));
  });
}

export const POST = action;
export const DELETE = action;
