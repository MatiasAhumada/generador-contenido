import { getPrisma } from "@/lib/prisma";

const include = { steps: { where: { key: { in: ["render", "assets"] } }, select: { key: true, outputs: true } },
  files: { select: { path: true } },
  jobs: { orderBy: { createdAt: "desc" as const }, take: 1 } };

export function listShorts(studioId: string, page = 0) {
  return getPrisma().project.findMany({
    where: { studioId, trashedAt: null, workshop: false, config: { path: ["shorts", "version"], equals: 1 } },
    orderBy: [{ createdAt: "desc" }, { publicId: "asc" }], skip: page * 24, take: 25,
    include,
  });
}

export function findShort(studioId: string, publicId: string) {
  return getPrisma().project.findFirst({ where: { studioId, publicId, trashedAt: null, workshop: false, config: { path: ["shorts", "version"], equals: 1 } }, include });
}
