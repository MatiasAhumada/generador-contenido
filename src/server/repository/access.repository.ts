import { LOGIN_BUCKET, LOGIN_MAX_ATTEMPTS, LOGIN_MAX_FAILURES, LOGIN_WINDOW_MS } from "@/constants/access.constant";
import type { Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";

const loginUserSelect = {
  id: true,
  username: true,
  passwordHash: true,
  lockedUntil: true,
  studio: { select: { id: true } },
} satisfies Prisma.UserSelect;

export function getSession(digest: string) {
  return getPrisma().session.findFirst({
    where: { digest, expiresAt: { gt: new Date() } },
    include: { user: { include: { studio: true } } },
  });
}

export async function provisionSession(digest: string, expiresAt: Date): Promise<void> {
  await getPrisma().$transaction([
    getPrisma().session.deleteMany({ where: { expiresAt: { lte: new Date() } } }),
    getPrisma().session.create({ data: { digest, expiresAt } }),
  ]);
}

export async function revokeSession(digest: string): Promise<void> {
  await getPrisma().session.deleteMany({ where: { digest } });
}

export async function reserveLogin(ip: string | null): Promise<boolean> {
  return getPrisma().$transaction(async (transaction) => {
    await transaction.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext(${LOGIN_BUCKET}))`;
    const now = new Date();
    const limit = await transaction.loginLimit.findUnique({ where: { bucket: LOGIN_BUCKET } });
    if (limit?.lockedUntil && limit.lockedUntil > now) return false;
    const resetAt = new Date(now.getTime() + LOGIN_WINDOW_MS);
    if (!limit || limit.resetAt <= now) {
      const fresh = { attempts: 0, failures: 0, resetAt, lockedUntil: null };
      await transaction.loginLimit.upsert({
        where: { bucket: LOGIN_BUCKET }, create: { bucket: LOGIN_BUCKET, ...fresh }, update: fresh,
      });
    }
    if (!ip) {
      const updated = await transaction.loginLimit.update({ where: { bucket: LOGIN_BUCKET }, data: { attempts: { increment: 1 } } });
      return updated.attempts <= LOGIN_MAX_ATTEMPTS;
    }
    await transaction.loginLimit.deleteMany({ where: { bucket: { startsWith: "ip:" }, resetAt: { lte: now } } });
    const bucket = `ip:${ip}`;
    const attempt = await transaction.loginLimit.upsert({
      where: { bucket }, create: { bucket, resetAt, attempts: 1 }, update: { attempts: { increment: 1 } },
    });
    return attempt.attempts <= LOGIN_MAX_ATTEMPTS;
  });
}

export async function loginCandidates(username?: string) {
  if (username) {
    const matches = await getPrisma().$queryRaw<{ id: number }[]>`
      SELECT "id" FROM "User" WHERE lower("username" COLLATE "C") = lower(${username} COLLATE "C")`;
    const match = matches[0];
    if (!match) return [];
    return getPrisma().user.findMany({ where: { id: match.id, isActive: true }, select: loginUserSelect });
  }
  return getPrisma().user.findMany({ where: { isActive: true, studio: { isNot: null } }, orderBy: { id: "asc" }, select: loginUserSelect });
}

export async function recordLoginFailure(agent: string, ip: string | null, reason: string, penalize: boolean): Promise<void> {
  await getPrisma().$transaction(async (transaction) => {
    if (penalize) {
      await transaction.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext(${LOGIN_BUCKET}))`;
      const limit = await transaction.loginLimit.update({
        where: { bucket: LOGIN_BUCKET }, data: { failures: { increment: 1 } },
      });
      if (limit.failures >= LOGIN_MAX_FAILURES) {
        const now = Date.now();
        if (!limit.lockedUntil || limit.lockedUntil.getTime() <= now) {
          await transaction.loginLimit.update({
            where: { bucket: LOGIN_BUCKET }, data: { lockedUntil: new Date(now + LOGIN_WINDOW_MS) },
          });
        }
      }
    }
    await transaction.loginEvent.create({ data: { agent, ip, success: false, reason } });
  });
}

export async function rotateSession(
  previous: string, digest: string, userId: number, passwordHash: string, expiresAt: Date, agent: string, ip: string | null,
) {
  return getPrisma().$transaction(async (transaction) => {
    const consumed = await transaction.session.deleteMany({ where: { digest: previous, expiresAt: { gt: new Date() } } });
    if (!consumed.count) return null;

    const now = new Date();
    const verified = await transaction.user.updateMany({
      where: { id: userId, isActive: true, passwordHash, OR: [{ lockedUntil: null }, { lockedUntil: { lte: now } }] },
      data: { lastLoginAt: now },
    });
    if (!verified.count) return null;
    const user = await transaction.user.findUniqueOrThrow({ where: { id: userId } });
    await transaction.session.create({ data: { digest, userId, expiresAt } });
    await transaction.loginLimit.update({ where: { bucket: LOGIN_BUCKET }, data: { failures: 0, lockedUntil: null } });
    await transaction.loginEvent.create({
      data: { userId, username: user.username, agent, ip, success: true, reason: "ok" },
    });
    return user;
  });
}
