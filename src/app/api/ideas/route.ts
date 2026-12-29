import { z } from "zod";
import { effortSchema, modelSchema } from "@/server/domain/job";
import { jsonBody, studioRoute } from "@/server/http/route";
import { suggestStory } from "@/server/services/story.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

const requestSchema = z.strictObject({
  modalidad: z.enum(["premium", "local"]).optional(),
  modelo: modelSchema, esfuerzo: effortSchema, anterior: z.string().max(500),
});

export function POST(request: Request) {
  return studioRoute(request, true, async studio => {
    const { anterior, modalidad, ...choice } = await jsonBody(request, requestSchema);
    return jsonResponse(await suggestStory(studio, choice, anterior, request.signal, modalidad), 201);
  });
}
