import { Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";
import type { ExportDraft } from "@/server/domain/job";
import { activeSlot } from "@/server/domain/project-input";
import { cleanRenderOrphans, openExport, removeExport } from "@/server/storage/exports";

const DELIVERY_SECONDS = 3_600;

export async function registerExport(database: Prisma.TransactionClient, projectId: string, version: number, draft: ExportDraft) {
  const [row] = await database.$queryRaw<{ expiresAt: Date }[]>`
    INSERT INTO "Export" ("id", "projectId", "version", "checksum", "bytes", "expiresAt")
    VALUES (${draft.id}, ${projectId}, ${version}, ${draft.checksum}, ${draft.bytes}, clock_timestamp() + ${DELIVERY_SECONDS} * interval '1 second')
    RETURNING "expiresAt"`;
  return row.expiresAt;
}

export async function getActiveExport(studioId: string, project: string, id: string, download: boolean) {
  async function resolve(database: Prisma.TransactionClient) {
    const [row] = await database.$queryRaw<{ checksum: string; createdAt: Date; expiresAt: Date; valid: boolean }[]>`
      SELECT e."checksum", e."createdAt", e."expiresAt", (e."expiresAt" > clock_timestamp() AND e."purgedAt" IS NULL) AS valid
      FROM "Export" e JOIN "Project" p ON e."projectId" = p."id"
      JOIN "StepState" s ON s."projectId" = p."id" AND s."key" = 'render'
      JOIN "StepVersion" v ON v."stepId" = s."id" AND v."number" = e."version"
      WHERE v."outputs"->>'requiere_revision' IS DISTINCT FROM 'true'
        AND e."id" = ${id} AND p."studioId" = ${studioId} AND p."slot" = ${activeSlot(project)}
      ${download ? Prisma.sql`FOR SHARE OF s, e` : Prisma.empty}`;
    if (!row) return { state: "missing" } as const;
    if (!row.valid) return { state: "expired" } as const;
    const file = await openExport(id);
    if (!file) return { state: "expired" } as const;
    if (!download) { await file.close(); return { state: "ready", row, file: null } as const; }
    return { state: "ready", row, file } as const;
  }
  // Gallery metadata must not hold a database transaction while checking the disk.
  // A download still locks its rows until its file handle has been opened.
  return download ? getPrisma().$transaction(resolve) : resolve(getPrisma());
}

export async function cleanupExpiredExports() {
  await getPrisma().$transaction(async (database) => {
    const expired = await database.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "Export" WHERE "purgedAt" IS NULL AND "expiresAt" <= clock_timestamp()
      ORDER BY "expiresAt" FOR UPDATE SKIP LOCKED LIMIT 40`;
    for (const { id } of expired) {
      if (await removeExport(id)) await database.export.update({ where: { id }, data: { purgedAt: new Date() } });
    }
  });
}

export async function cleanupOrphans() {
  return cleanRenderOrphans(async (id) => Boolean(await getPrisma().export.findUnique({ where: { id }, select: { id: true } })));
}
