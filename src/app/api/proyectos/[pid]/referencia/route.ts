import { z } from "zod";
import { jsonBody, studioRoute } from "@/server/http/route";
import { getReference, saveReference } from "@/server/services/visual-reference.service";
import { referenceUpload } from "@/schemas/visual-reference.schema";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export async function GET(request: Request, context: { params: Promise<{ pid: string }> }) {
  const { pid } = await context.params;
  return studioRoute(request, false, async (studio) => jsonResponse({ referencia: await getReference(studio, pid) }));
}
export async function PUT(request: Request, context: { params: Promise<{ pid: string }> }) {
  const { pid } = await context.params;
  return studioRoute(request, true, async (studio) => jsonResponse({ referencia: await saveReference(studio, pid, await jsonBody(request, z.union([referenceUpload, z.null()]))) }));
}
