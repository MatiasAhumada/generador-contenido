import { z } from "zod";
import { ApiError } from "@/server/errors/api-error";

const setting = z.enum(["live", "verify"]);

export function writeMode() {
  return setting.parse(process.env.STUDIO_WRITE_MODE || "live");
}

export function assertWritesAllowed() {
  if (writeMode() === "verify") throw new ApiError(503, "CUTOVER_READ_ONLY", "El estudio está verificando la migración. Las escrituras están pausadas.");
}
