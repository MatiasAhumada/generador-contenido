import { getPrisma } from "@/lib/prisma";
import type { JsonObject } from "@/server/domain/json";
import { writeStudio } from "./studio.repository";

export function listRecipes(studioId: string) {
  return getPrisma().recipe.findMany({ where: { studioId }, orderBy: { publicId: "asc" } });
}

export async function upsertRecipe(studioId: string, recipe: { id?: string; tab: string; name: string; primary: boolean; data: JsonObject }) {
  return writeStudio(studioId, async (database) => {
    let publicId = recipe.id;
    if (!publicId) {
      const taken = new Set((await database.recipe.findMany({ where: { studioId }, select: { publicId: true } })).map((row) => row.publicId));
      let suffix = 1;
      while (taken.has(`rc${suffix}`)) suffix++;
      publicId = `rc${suffix}`;
    }
    const existing = await database.recipe.findUnique({ where: { studioId_publicId: { studioId, publicId } } });
    const primary = recipe.primary || Boolean(existing?.primary && existing.tab === recipe.tab);
    if (primary) await database.recipe.updateMany({ where: { studioId, tab: recipe.tab, primary: true }, data: { primary: false } });
    const values = { tab: recipe.tab, name: recipe.name, data: recipe.data, primary };
    return database.recipe.upsert({ where: { studioId_publicId: { studioId, publicId } }, create: { studioId, publicId, ...values }, update: values });
  });
}

export async function deleteRecipe(studioId: string, publicId: string): Promise<boolean> {
  const result = await getPrisma().recipe.deleteMany({ where: { studioId, publicId } });
  return Boolean(result.count);
}
