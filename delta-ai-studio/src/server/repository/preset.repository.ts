import type { Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";
import { activeSlot } from "@/server/domain/project-input";

export function presetsForStudio(studioId: string) {
  return getPrisma().preset.findMany({ where: { studioId }, include: { files: true }, orderBy: { updatedAt: "desc" } });
}

export function studioWorkshops(studioId: string) {
  return getPrisma().project.findMany({
    where: { studioId, workshop: true, trashedAt: null },
    select: { publicId: true, name: true, updatedAt: true }, orderBy: { updatedAt: "desc" },
  });
}

export function findProjectMedia(studioId: string, publicId: string, path: string, database: Prisma.TransactionClient = getPrisma()) {
  return database.projectArtifact.findFirst({
    where: { path, project: { studioId, slot: activeSlot(publicId) }, artifact: { studioId } }, include: { artifact: true },
  });
}

export function studioPreset(database: Prisma.TransactionClient, studioId: string, publicId: string, channelOnly = false) {
  let type: string | undefined;
  if (channelOnly) type = "canal";
  return database.preset.findFirst({ where: { studioId, publicId, type, trashedAt: null }, include: { files: true } });
}

export function presetWithWeight(database: Prisma.TransactionClient, studioId: string, publicId: string, trashed: boolean) {
  let trashedAt: Prisma.DateTimeNullableFilter | null = null;
  if (trashed) trashedAt = { not: null };
  return database.preset.findFirst({
    where: { studioId, publicId, trashedAt }, include: { files: { include: { artifact: { select: { bytes: true } } } } },
  });
}

export async function storePreset(
  database: Prisma.TransactionClient, studioId: string, publicId: string, values: Pick<Prisma.PresetUncheckedCreateInput, "type" | "name" | "note" | "data" | "thumbnail">,
  files: { path: string; artifactId: string }[],
) {
  const preset = await database.preset.upsert({
    where: { studioId_publicId: { studioId, publicId } }, create: { studioId, publicId, ...values }, update: values,
  });
  await database.presetArtifact.deleteMany({ where: { presetId: preset.id } });
  if (files.length) await database.presetArtifact.createMany({ data: files.map((file) => ({ ...file, presetId: preset.id })) });
  return { ...preset, files };
}

export async function copyPreset(
  database: Prisma.TransactionClient, values: Prisma.PresetUncheckedCreateInput, files: { path: string; artifactId: string }[],
) {
  const preset = await database.preset.create({ data: values });
  if (files.length) await database.presetArtifact.createMany({ data: files.map(({ path, artifactId }) => ({ presetId: preset.id, path, artifactId })) });
  return { ...preset, files };
}

export function savePresetFields(database: Prisma.TransactionClient, id: string, data: Prisma.PresetUncheckedUpdateInput) {
  return database.preset.update({ where: { id }, data });
}

export function removePreset(database: Prisma.TransactionClient, id: string) {
  return database.preset.delete({ where: { id } });
}

export function findPresetMedia(studioId: string, publicId: string, path?: string) {
  return getPrisma().presetArtifact.findFirst({
    where: { path, preset: { studioId, publicId, trashedAt: null }, artifact: { studioId } },
    include: { artifact: true, preset: { select: { thumbnail: true } } },
  });
}
