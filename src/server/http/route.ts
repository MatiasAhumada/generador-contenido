import { z } from "zod";
import { assertWritesAllowed } from "@/server/config/cutover";
import { ApiError } from "@/server/errors/api-error";
import { authenticatedStudio } from "@/server/services/access.service";
import { apiErrorResponse } from "@/utils/handlers/apiError.handler";

const MAX_BODY_BYTES = 2_000_000;
const CLIENT_ERRORS = {
  body: [400, "INVALID_BODY", "El cuerpo de la petición no es válido."],
  size: [413, "BODY_TOO_LARGE", "El cuerpo de la petición supera el límite."],
  resource: [404, "NOT_FOUND", "No existe el recurso solicitado."],
  conflict: [409, "CONFLICT", "La operación entra en conflicto con el estado actual."],
} as const;

export function notFound(): never {
  throw new ApiError(...CLIENT_ERRORS.resource);
}

export function conflict(message?: string): never {
  const [status, code, fallback] = CLIENT_ERRORS.conflict;
  throw new ApiError(status, code, message ?? fallback);
}

export async function bodyText(request: Request): Promise<string> {
  const reader = request.body?.getReader();
  if (!reader) return "";
  const pieces: Uint8Array[] = [];
  let length = 0;
  try {
    let chunk = await reader.read();
    while (!chunk.done) {
      length += chunk.value.length;
      if (length > MAX_BODY_BYTES) {
        await reader.cancel();
        throw new ApiError(...CLIENT_ERRORS.size);
      }
      pieces.push(chunk.value);
      chunk = await reader.read();
    }
    return new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(pieces));
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(...CLIENT_ERRORS.body);
  } finally {
    reader.releaseLock();
  }
}

export async function jsonBody<T>(request: Request, schema: z.ZodType<T>, empty = false): Promise<T> {
  const text = await bodyText(request);
  let parsed: unknown;
  try {
    if (empty && !text) parsed = {};
    else parsed = JSON.parse(text);
  } catch {
    throw new ApiError(...CLIENT_ERRORS.body);
  }
  return schema.parse(parsed);
}

export async function route(action: () => Promise<Response>): Promise<Response> {
  try {
    return await action();
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export function studioRoute(request: Request, mutation: boolean, action: (studioId: string) => Promise<Response>) {
  return route(async () => {
    const { studioId } = await authenticatedStudio(request, mutation);
    if (mutation) assertWritesAllowed();
    return action(studioId);
  });
}

export function operatorRoute(request: Request, mutation: boolean,
  action: (studioId: string, userId: number) => Promise<Response>) {
  return route(async () => {
    const { studioId, user } = await authenticatedStudio(request, mutation);
    if (user.role !== "admin") throw new ApiError(403, "OPERATIONS_ONLY", "La revisión de consumos requiere acceso de operación.");
    if (mutation) assertWritesAllowed();
    return action(studioId, user.id);
  });
}
