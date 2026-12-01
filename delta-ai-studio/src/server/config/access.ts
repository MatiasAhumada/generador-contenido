import { isIP } from "node:net";
import { z } from "zod";
import { LOCAL_ORIGIN } from "@/constants/access.constant";

const originSchema = z.url({ protocol: /^https?$/, hostname: /.+/ });

export function accessOrigin(): URL {
  const configured = process.env.STUDIO_ORIGIN;
  if (!configured && process.env.NODE_ENV === "production") throw new Error("Falta STUDIO_ORIGIN.");
  const parsed = originSchema.safeParse(configured ?? LOCAL_ORIGIN);
  if (!parsed.success) throw new Error("STUDIO_ORIGIN no es un origen válido.");
  const origin = new URL(parsed.data);
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname);
  if (origin.protocol !== "https:" && !loopback) {
    throw new Error("STUDIO_ORIGIN debe usar HTTPS fuera de loopback.");
  }
  if (origin.pathname !== "/" || origin.search || origin.hash || origin.username || origin.password) {
    throw new Error("STUDIO_ORIGIN debe contener solo el origen público.");
  }
  return origin;
}

export function trustedClientIp(request: Request): string | null {
  if (process.env.STUDIO_TRUST_PROXY_IP !== "true") return null;
  const forwarded = request.headers.get("x-real-ip")?.trim();
  if (!forwarded || !isIP(forwarded)) return null;
  return forwarded;
}
