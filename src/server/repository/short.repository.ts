import { asJsonObject } from "@/server/domain/json";
import { shortPlanSchema } from "@/schemas/short.schema";
import { getPrisma } from "@/lib/prisma";

export async function recentScripts(studioId: string) {
  const scripts = await getPrisma().stepState.findMany({
    where: { key: "guion", activeNumber: { not: null }, project: { studioId, workshop: false, config: { path: ["flujo_idea_v2"], equals: true } } },
    select: { outputs: true }, orderBy: { project: { updatedAt: "desc" } }, take: 25,
  });
  return scripts.flatMap(({ outputs }) => {
    const script = shortPlanSchema.safeParse(asJsonObject(outputs).short_plan);
    if (!script.success) return [];
    return [script.data.bloques.map(block => block.texto).join(" ").slice(0, 2000)];
  });
}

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
