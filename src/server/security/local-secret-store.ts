import { randomBytes, randomUUID } from "node:crypto";
import { linkSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, resolve } from "node:path";
import { z } from "zod";
import { ApiError } from "@/server/errors/api-error";

const keySchema = z.string().regex(/^[A-Za-z0-9+/]{43}=$/);
const filesystemError = z.object({ code: z.string() });

export function providerEncryptionKey(): Buffer {
  const configured = process.env.STUDIO_SECRET_KEY;
  if (configured) {
    const parsed = keySchema.safeParse(configured);
    if (!parsed.success) throw new ApiError(503, "SECRET_STORE_UNAVAILABLE", "La clave maestra configurada no es válida.");
    return Buffer.from(parsed.data, "base64");
  }
  let path = resolve(process.cwd(), ".local", "secrets", "providers.key");
  if (process.env.STUDIO_SECRET_FILE) path = z.string().refine(isAbsolute).parse(process.env.STUDIO_SECRET_FILE);
  try {
    try { return Buffer.from(keySchema.parse(readFileSync(path, "utf8").trim()), "base64"); }
    catch (error) {
      if (filesystemError.safeParse(error).data?.code !== "ENOENT") throw error;
    }
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    const candidate = `${path}.${randomUUID()}.tmp`;
    writeFileSync(candidate, randomBytes(32).toString("base64"), { flag: "wx", mode: 0o600 });
    try {
      try { linkSync(candidate, path); }
      catch (error) { if (filesystemError.safeParse(error).data?.code !== "EEXIST") throw error; }
    } finally { unlinkSync(candidate); }
    return Buffer.from(keySchema.parse(readFileSync(path, "utf8").trim()), "base64");
  } catch {
    throw new ApiError(503, "SECRET_STORE_UNAVAILABLE", "No se pudo abrir el almacén privado de claves del servidor.");
  }
}

export function providerSecretStoreAvailable(): boolean {
  try { providerEncryptionKey(); return true; }
  catch { return false; }
}
