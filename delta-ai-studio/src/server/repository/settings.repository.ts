import { getPrisma } from "@/lib/prisma";
import { asJsonObject, type JsonObject } from "@/server/domain/json";
import { writeStudio } from "./studio.repository";

export async function loadSettings(studioId: string): Promise<JsonObject> {
  const row = await getPrisma().setting.findUnique({ where: { studioId } });
  return asJsonObject(row?.values ?? {});
}

export async function saveSettings(studioId: string, changes: JsonObject): Promise<JsonObject> {
  return writeStudio(studioId, async (database) => {
    const previous = await database.setting.findUnique({ where: { studioId } });
    const values = { ...asJsonObject(previous?.values ?? {}), ...changes };
    await database.setting.upsert({ where: { studioId }, create: { studioId, values }, update: { values } });
    return values;
  });
}
