import { z } from "zod";
import { effortSchema, modelSchema } from "@/server/domain/job";
import { jsonBody, studioRoute } from "@/server/http/route";
import { suggestStory } from "@/server/services/story.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

const requestSchema = z.strictObject({
  modelo: modelSchema, esfuerzo: effortSchema, anterior: z.string().max(500),
});

export function POST(request: Request) {
  return studioRoute(request, true, async studio => {
    const { anterior, ...choice } = await jsonBody(request, requestSchema);
    return jsonResponse(await suggestStory(studio, choice, anterior, request.signal), 201);
  });
}
