import { jsonBody, studioRoute } from "@/server/http/route";
import { readStoryStyle, saveStoryStyle, storyStyleEdit } from "@/server/services/story-style.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";
export function GET(request: Request, context: { params: Promise<{ pid: string }> }) { return studioRoute(request, false, async studio => jsonResponse(await readStoryStyle(studio, (await context.params).pid))); }
export function PUT(request: Request, context: { params: Promise<{ pid: string }> }) { return studioRoute(request, true, async studio => jsonResponse(await saveStoryStyle(studio, (await context.params).pid, await jsonBody(request, storyStyleEdit)))); }
