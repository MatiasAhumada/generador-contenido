import { z } from "zod";
import { jsonObjectSchema } from "@/server/domain/json";
import { slugSchema } from "@/server/domain/project-input";
import { jsonBody, notFound, studioRoute } from "@/server/http/route";
import { projectMedia } from "@/server/services/media.service";
import { applyCaptures, captureInfo, createCapture, deleteCapture } from "@/server/services/capture.service";
import { approveMoodboard, enqueueVisual, importSoundCatalog, noteMutation, readVisual, retainScenes, saveVisual, searchSoundCatalog, uploadVisual } from "@/server/services/visual.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

type Context = RouteContext<"/api/proyectos/[pid]/[...visual]">;
const noteId = z.uuid();
const imageName = z.string().regex(/^[a-f0-9-]{36}\.webp$/);

export function GET(request: Request, context: Context) {
  return studioRoute(request, false, async (studioId) => {
    const { pid, visual } = await context.params;
    const project = slugSchema.parse(pid);
    if (visual[0] === "repaso" && visual[1] === "imagenes" && visual.length === 3) {
      return projectMedia(request, studioId, project, `repaso/imagenes/${imageName.parse(visual[2])}`);
    }
    const resource = visual.join("/");
    const query = new URL(request.url).searchParams;
    if (resource === "sonido/catalogo") {
      return jsonResponse(jsonObjectSchema.parse(await searchSoundCatalog(studioId, project, {
        proveedor: query.get("proveedor"), consulta: query.get("consulta"),
      }, request.signal)));
    }
    if (resource === "capturas" || resource === "capturas/contexto") {
      return jsonResponse(jsonObjectSchema.parse(await captureInfo(studioId, project, query, resource.endsWith("/contexto"))));
    }
    const result = await readVisual(studioId, project, resource, query);
    if (result instanceof Response) return result;
    return jsonResponse(jsonObjectSchema.parse(result));
  });
}

export function PUT(request: Request, context: Context) {
  return studioRoute(request, true, async (studioId) => {
    const { pid, visual } = await context.params;
    const project = slugSchema.parse(pid);
    const body = await jsonBody(request, jsonObjectSchema, true);
    if (visual[0] === "repaso" && visual.length === 2) return jsonResponse(await noteMutation(studioId, project, body, noteId.parse(visual[1])));
    return jsonResponse(await saveVisual(studioId, project, visual.join("/"), body));
  });
}

export function POST(request: Request, context: Context) {
  return studioRoute(request, true, async (studioId) => {
    const { pid, visual } = await context.params;
    const project = slugSchema.parse(pid);
    const resource = visual.join("/");
    if (resource === "capturas") return jsonResponse(jsonObjectSchema.parse(await createCapture(request, studioId, project)), 201);
    if (resource === "sonido/catalogo/importar") {
      const body = await jsonBody(request, jsonObjectSchema, true);
      return jsonResponse(jsonObjectSchema.parse(await importSoundCatalog(studioId, project, body, request.signal)), 201);
    }
    if (resource === "repaso/imagenes" || resource === "estilo/referencias") return jsonResponse(await uploadVisual(request, studioId, project, resource), 201);
    if (resource === "sonido/archivos") return jsonResponse(await uploadVisual(request, studioId, project, resource, "audio"), 201);
    const body = await jsonBody(request, jsonObjectSchema, true);
    if (resource === "repaso") return jsonResponse(await noteMutation(studioId, project, body), 201);
    if (resource === "capturas/aplicar") return jsonResponse(await applyCaptures(studioId, project, body, request.headers.get("idempotency-key")), 202);
    if (resource === "moodboard/aprobar") return jsonResponse(await approveMoodboard(studioId, project, body));
    if (resource === "conservacion/aplicar") return jsonResponse(await retainScenes(studioId, project, body.plan ?? body));
    if (visual[0] === "escenas" && visual[2] === "vale" && visual.length === 3) {
      return jsonResponse(await retainScenes(studioId, project, { conservar: [visual[1]] }));
    }
    return jsonResponse(await enqueueVisual(studioId, project, resource, body, request.headers.get("idempotency-key")), 202);
  });
}

export function DELETE(request: Request, context: Context) {
  return studioRoute(request, true, async (studioId) => {
    const { pid, visual } = await context.params;
    if (visual.length !== 2) notFound();
    if (visual[0] === "capturas") return jsonResponse(await deleteCapture(studioId, slugSchema.parse(pid), noteId.parse(visual[1])));
    if (visual[0] !== "repaso") notFound();
    return jsonResponse(await noteMutation(studioId, slugSchema.parse(pid), {}, noteId.parse(visual[1]), true));
  });
}
