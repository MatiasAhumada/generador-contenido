import { z } from "zod";
import { castId, castUpload } from "@/schemas/cast.schema";
import { jsonBody, studioRoute } from "@/server/http/route";
import { editCast, castView } from "@/server/services/cast.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export function GET(request: Request, context: { params: Promise<{ pid: string }> }) { return studioRoute(request, false, async (studio) => jsonResponse(await castView(studio, (await context.params).pid))); }
export function PUT(request: Request, context: { params: Promise<{ pid: string }> }) { return studioRoute(request, true, async (studio) => jsonResponse({ elenco: await editCast(studio, (await context.params).pid, await jsonBody(request, castUpload)) })); }
export function DELETE(request: Request, context: { params: Promise<{ pid: string }> }) { return studioRoute(request, true, async (studio) => { const input = await jsonBody(request, z.object({ id: castId }).strict()); return jsonResponse({ elenco: await editCast(studio, (await context.params).pid, input.id, true) }); }); }
