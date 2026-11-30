import { z } from "zod";
import { API_ERRORS } from "@/constants/api-errors.constant";
import { ApiError } from "@/server/errors/api-error";

const JSON_HEADERS = { "Cache-Control": "no-store" };

export function jsonResponse(body: object, status = 200): Response {
  return Response.json(body, { status, headers: JSON_HEADERS });
}

export function apiErrorResponse(error: unknown): Response {
  if (error instanceof z.ZodError) {
    return jsonResponse({ ok: false, error: API_ERRORS.validation.message, code: API_ERRORS.validation.code }, API_ERRORS.validation.status);
  }
  if (error instanceof ApiError) {
    return Response.json(
      { ok: false, error: error.message, code: error.code },
      { status: error.status, headers: JSON_HEADERS },
    );
  }

  const { status, code, message } = API_ERRORS.unexpected;
  console.error(code);
  return Response.json(
    { ok: false, error: message, code },
    { status, headers: JSON_HEADERS },
  );
}
