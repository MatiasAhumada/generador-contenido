import { ANONYMOUS_TTL_SECONDS, CSRF_HEADER, MAX_CONCURRENT_PASSWORD_CHECKS, SESSION_COOKIE, SESSION_TTL_SECONDS, TOKEN_PATTERN } from "@/constants/access.constant";
import type { User } from "@/generated/prisma/client";
import { accessOrigin, trustedClientIp } from "@/server/config/access";
import { ApiError } from "@/server/errors/api-error";
import { getSession, loginCandidates, provisionSession, recordLoginFailure, reserveLogin, revokeSession, rotateSession } from "@/server/repository/access.repository";
import { csrfFor, csrfMatches, newToken, sessionDigest } from "@/server/security/access-token";
import { verifyLegacyPassword } from "@/server/security/legacy-password";

const ACCESS_ERRORS = {
  authentication: [401, "AUTH_REQUIRED", "No has iniciado sesión."],
  csrf: [403, "INVALID_CSRF", "Token de seguridad caducado."],
  credentials: [401, "INVALID_CREDENTIALS", "Contraseña incorrecta."],
  limit: [429, "LOGIN_LIMIT", "Demasiados intentos. Vuelve a intentarlo en unos minutos."],
} as const;
const REDIRECT_FALLBACK = "/";
const REDIRECT_REJECTED_CHARACTERS = /[\\\s"'<>\u0000-\u001f\u007f]/;
let checksInProgress = 0;

function requestToken(request: Request): string | null {
  const cookies = request.headers.get("cookie")?.split(";") ?? [];
  const token = cookies.find((cookie) => cookie.trim().startsWith(`${SESSION_COOKIE}=`))
    ?.trim().slice(SESSION_COOKIE.length + 1);
  if (!token || !TOKEN_PATTERN.test(token)) return null;
  return token;
}

function expireAfter(seconds: number): Date {
  return new Date(Date.now() + seconds * 1000);
}

function assertOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  if (origin && origin !== accessOrigin().origin) throw new ApiError(...ACCESS_ERRORS.csrf);
}

function assertCsrf(request: Request, token: string | null, submitted?: string): asserts token is string {
  assertOrigin(request);
  const received = request.headers.get(CSRF_HEADER) ?? submitted ?? "";
  if (!token || !csrfMatches(token, received)) throw new ApiError(...ACCESS_ERRORS.csrf);
}

export function publicUser(user: User) {
  return {
    id: user.id, username: user.username, displayName: user.displayName || user.username,
    email: user.email, role: user.role, lastLoginAt: user.lastLoginAt,
  };
}

export function sessionCookie(token: string, maxAge: number): string {
  const cookie = `${SESSION_COOKIE}=${token}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax`;
  if (accessOrigin().protocol === "https:") return `${cookie}; Secure`;
  return cookie;
}

export async function issueCsrf(request: Request) {
  assertOrigin(request);
  const existing = requestToken(request);
  if (existing && await getSession(sessionDigest(existing))) {
    return { csrfToken: csrfFor(existing), cookie: null };
  }
  const token = newToken();
  await provisionSession(sessionDigest(token), expireAfter(ANONYMOUS_TTL_SECONDS));
  return { csrfToken: csrfFor(token), cookie: sessionCookie(token, ANONYMOUS_TTL_SECONDS) };
}

export async function authenticatedStudio(request: Request, mutation: boolean) {
  const token = requestToken(request);
  if (!token) throw new ApiError(...ACCESS_ERRORS.authentication);
  const session = await getSession(sessionDigest(token));
  const user = session?.user;
  if (!session || !user?.isActive || !user.studio) throw new ApiError(...ACCESS_ERRORS.authentication);
  if (mutation) assertCsrf(request, token);
  return { studioId: user.studio.id, user, loggedInAt: session.createdAt };
}

export function safeDestination(value: string | undefined): string {
  const text = value?.trim();
  if (!text?.startsWith("/") || text.startsWith("//") || REDIRECT_REJECTED_CHARACTERS.test(text)) {
    return REDIRECT_FALLBACK;
  }
  const destination = new URL(text, accessOrigin());
  if (destination.origin !== accessOrigin().origin || destination.pathname === "/login" ||
      destination.pathname === "/v2/login" || destination.pathname.startsWith("/api/")) {
    return REDIRECT_FALLBACK;
  }
  return `${destination.pathname}${destination.search}${destination.hash}`;
}

export async function login(request: Request, input: { password: string; username?: string; _csrf?: string; next?: string }) {
  const previous = requestToken(request);
  assertCsrf(request, previous, input._csrf);
  const previousDigest = sessionDigest(previous);
  if (!await getSession(previousDigest)) throw new ApiError(...ACCESS_ERRORS.csrf);
  if (checksInProgress >= MAX_CONCURRENT_PASSWORD_CHECKS) throw new ApiError(...ACCESS_ERRORS.limit);

  checksInProgress++;
  try {
    const agent = request.headers.get("user-agent")?.slice(0, 512) ?? "";
    const ip = trustedClientIp(request);
    if (!await reserveLogin(ip)) {
      await recordLoginFailure(agent, ip, "acceso_bloqueado", false);
      throw new ApiError(...ACCESS_ERRORS.limit);
    }
    const candidates = await loginCandidates(input.username);
    let selected = null;
    if (!candidates.length) await verifyLegacyPassword(input.password);
    for (const candidate of candidates) {
      const verified = await verifyLegacyPassword(input.password, candidate.passwordHash);
      if (!selected && verified && candidate.studio && (!candidate.lockedUntil || candidate.lockedUntil <= new Date())) {
        selected = candidate;
      }
    }
    if (!selected) {
      await recordLoginFailure(agent, ip, "password_incorrecta", true);
      throw new ApiError(...ACCESS_ERRORS.credentials);
    }
    const token = newToken();
    const user = await rotateSession(previousDigest, sessionDigest(token), selected.id, selected.passwordHash, expireAfter(SESSION_TTL_SECONDS), agent, ip);
    if (!user) throw new ApiError(...ACCESS_ERRORS.csrf);
    return { user: publicUser(user), redirect: safeDestination(input.next), cookie: sessionCookie(token, SESSION_TTL_SECONDS) };
  } finally {
    checksInProgress--;
  }
}

export async function logout(request: Request, submitted?: string): Promise<string> {
  const token = requestToken(request);
  assertCsrf(request, token, submitted);
  const digest = sessionDigest(token);
  if (!await getSession(digest)) throw new ApiError(...ACCESS_ERRORS.csrf);
  await revokeSession(digest);
  return sessionCookie("", 0);
}
