import { assistantQuery, assistantQuestion, assistantStatus, cancelChat, chatId, contextFor, openChat, sendQuestion, viewChat } from "@/server/services/assistant.service";
import { jsonBody, notFound, studioRoute } from "@/server/http/route";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

type Context = RouteContext<"/api/asistente/[[...segments]]">;

export function GET(request: Request, context: Context) {
  return studioRoute(request, false, async (studio) => {
    const segments = (await context.params).segments ?? [];
    if (!segments.length) return jsonResponse(await assistantStatus(studio, request.signal));
    if (segments.length === 1 && segments[0] === "foto") {
      const params = new URL(request.url).searchParams;
      const query = assistantQuery.parse({ proyecto: params.get("proyecto") || undefined, pestana: params.get("pestana") || undefined });
      const foto = JSON.stringify(await contextFor(studio, query.proyecto, { pestana: query.pestana }), null, 2);
      return jsonResponse({ foto, caracteres: Array.from(foto).length });
    }
    if (segments.length === 2 && segments[0] === "charlas") return jsonResponse(await viewChat(studio, chatId.parse(segments[1])));
    notFound();
  });
}

export function POST(request: Request, context: Context) {
  return studioRoute(request, true, async (studio) => {
    const segments = (await context.params).segments ?? [];
    if (segments.length === 1 && segments[0] === "probar") {
      const status = await assistantStatus(studio, request.signal);
      return jsonResponse({ ...status, probadas: status.cuentas });
    }
    if (segments[0] !== "charlas") notFound();
    if (segments.length === 1) return jsonResponse(await openChat(studio), 201);
    if (segments.length !== 3) notFound();
    const id = chatId.parse(segments[1]);
    if (segments[2] === "cancelar") return jsonResponse(await cancelChat(studio, id, false));
    if (segments[2] !== "mensajes") notFound();
    const input = await jsonBody(request, assistantQuestion);
    return jsonResponse(await sendQuestion(studio, id, input, request.signal), 202);
  });
}

export function DELETE(request: Request, context: Context) {
  return studioRoute(request, true, async (studio) => {
    const segments = (await context.params).segments ?? [];
    if (segments.length !== 2 || segments[0] !== "charlas") notFound();
    return jsonResponse(await cancelChat(studio, chatId.parse(segments[1]), true));
  });
}
