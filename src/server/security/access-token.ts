import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { TOKEN_BYTES, TOKEN_PATTERN } from "@/constants/access.constant";

export function newToken(): string {
  return randomBytes(TOKEN_BYTES).toString("base64url");
}

export function sessionDigest(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function csrfFor(token: string): string {
  return createHash("sha256").update("delta-studio-csrf:").update(token).digest("base64url");
}

export function csrfMatches(token: string, received: string): boolean {
  if (!TOKEN_PATTERN.test(received)) return false;
  return timingSafeEqual(Buffer.from(csrfFor(token)), Buffer.from(received));
}
