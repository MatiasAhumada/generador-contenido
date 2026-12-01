import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { ApiError } from "@/server/errors/api-error";

function encryptionKey(): Buffer {
  const value = process.env.STUDIO_SECRET_KEY ?? "";
  if (!/^[A-Za-z0-9+/]{43}=$/.test(value)) {
    throw new ApiError(503, "SECRET_STORE_UNAVAILABLE", "El almacén de claves necesita una clave maestra válida.");
  }
  return Buffer.from(value, "base64");
}

function associatedData(studioId: string, provider: string) {
  return Buffer.from(`delta-studio/provider/v1\0${studioId}\0${provider}`);
}

export function sealSecret(value: string, studioId: string, provider: string): string {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), nonce);
  cipher.setAAD(associatedData(studioId, provider));
  const output = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return `v1.${Buffer.concat([nonce, cipher.getAuthTag(), output]).toString("base64url")}`;
}

export function openSecret(value: string, studioId: string, provider: string): string {
  try {
    if (!value.startsWith("v1.")) throw new Error("Unsupported encryption format");
    const bytes = Buffer.from(value.slice(3), "base64url");
    const cipher = createDecipheriv("aes-256-gcm", encryptionKey(), bytes.subarray(0, 12));
    cipher.setAuthTag(bytes.subarray(12, 28));
    cipher.setAAD(associatedData(studioId, provider));
    return Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString("utf8");
  } catch {
    throw new ApiError(503, "SECRET_STORE_UNAVAILABLE", "No se pudo abrir la clave de este estudio.");
  }
}
