import { randomBytes } from "node:crypto";
import { STEP_KEYS, type StepKey } from "@/constants/pipeline.constant";
import type { Prisma, Project, StepState, StepUnit, StepVersion } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";
import { activeSlot, projectSlug, trashSlot } from "@/server/domain/project-input";
import { asJsonObject, type JsonObject } from "@/server/domain/json";
import { writeStudio } from "./studio.repository";
import { assertProjectIdle } from "./job.repository";

type ProjectDatabase = Prisma.TransactionClient;

type VersionSummary = Pick<StepVersion, "number" | "createdAt" | "signature" | "summary" | "params" | "paramsExact"> & { _count: { units: number } };

export type ProjectDetails = Project & {
  steps: (StepState & { units: StepUnit[]; versions: VersionSummary[] })[];
  files: { path: string }[];
};

async function projectDetails(database: ProjectDatabase, project: Project): Promise<ProjectDetails> {
  const steps = await database.stepState.findMany({ where: { projectId: project.id } });
  const stepIds = steps.map((step) => step.id);
  const units = await database.stepUnit.findMany({ where: { stepId: { in: stepIds } } });
  const versions = await database.stepVersion.findMany({
    where: { stepId: { in: stepIds } },
    select: { stepId: true, number: true, createdAt: true, signature: true, summary: true, params: true, paramsExact: true, _count: { select: { units: true } } },
  });
  const files = await database.projectArtifact.findMany({ where: { projectId: project.id }, select: { path: true } });
  return {
    ...project, files, steps: steps.map((step) => ({
      ...step, units: units.filter((unit) => unit.stepId === step.id),
      versions: versions.filter((version) => version.stepId === step.id),
    })),
  };
}

async function scopedProject(database: ProjectDatabase, studioId: string, publicId: string) {
  const project = await database.project.findUnique({
    where: { studioId_slot: { studioId, slot: activeSlot(publicId) } },
  });
  if (!project) return null;
  return projectDetails(database, project);
}

export function findProject(studioId: string, publicId: string, database?: ProjectDatabase) {
  if (database) return scopedProject(database, studioId, publicId);
  return getPrisma().$transaction((transaction) => scopedProject(transaction, studioId, publicId), {
    isolationLevel: "RepeatableRead",
  });
}

export function listProjects(studioId: string) {
  return getPrisma().project.findMany({
    where: { studioId, trashedAt: null, workshop: false },
    orderBy: [{ updatedAt: "desc" }, { publicId: "asc" }],
  });
}

export function findTrash(studioId: string, trashKey: string) {
  return getPrisma().project.findUnique({
    where: { studioId_trashKey: { studioId, trashKey } },
    include: { files: { include: { artifact: { select: { bytes: true } } } } },
  });
}

export function listTrash(studioId: string) {
  return getPrisma().project.findMany({
    where: { studioId, trashedAt: { not: null } },
    orderBy: { trashedAt: "desc" },
  });
}

export async function availableProjectId(database: ProjectDatabase, studioId: string, name: string): Promise<string> {
  const stem = projectSlug(name);
  const rows = await database.project.findMany({
    where: { studioId, trashedAt: null, publicId: { startsWith: stem } },
    select: { publicId: true },
  });
  const taken = new Set(rows.map((project) => project.publicId));
  let publicId = stem;
  for (let suffix = 2; taken.has(publicId); suffix++) publicId = `${stem}_${suffix}`;
  return publicId;
}

export function findActivePreset(database: ProjectDatabase, studioId: string, publicId: string) {
  return database.preset.findFirst({ where: { studioId, publicId, trashedAt: null }, include: { files: true } });
}

export function currentSettings(database: ProjectDatabase, studioId: string) {
  return database.setting.findUnique({ where: { studioId } });
}

export async function insertProject(
  database: ProjectDatabase, studioId: string, name: string, config: JsonObject,
  params: Partial<Record<StepKey, JsonObject>>, presetId?: string, files: { path: string; artifactId: string }[] = [],
) {
  const publicId = await availableProjectId(database, studioId, name);
  const project = await database.project.create({
    data: {
      publicId, slot: activeSlot(publicId), name, config, studioId, presetId,
    },
  });
  if (files.length) await database.projectArtifact.createMany({
    data: files.map((file) => ({ ...file, projectId: project.id })),
  });
  await database.stepState.createMany({
    data: STEP_KEYS.map((key) => ({ projectId: project.id, key, params: params[key] ?? {}, outputs: {}, metadata: {} })),
  });
  return projectDetails(database, project);
}

export async function moveProjectToTrash(studioId: string, publicId: string, transaction?: ProjectDatabase, workshopOnly = false) {
  async function move(database: ProjectDatabase) {
    const project = await database.project.findUnique({ where: { studioId_slot: { studioId, slot: activeSlot(publicId) } } });
    if (!project || (workshopOnly && !project.workshop)) return null;
    await assertProjectIdle(database, project.id);
    const now = new Date();
    const stamp = now.toISOString().slice(0, 19).replace(/[-:]/g, "");
    let trashKey = `${publicId}__${stamp}`;
    const collision = await database.project.findUnique({ where: { studioId_trashKey: { studioId, trashKey } } });
    if (collision) trashKey += `_${randomBytes(4).toString("hex")}`;
    return database.project.update({
      where: { id: project.id }, data: { trashKey, slot: trashSlot(trashKey), trashedAt: now, revision: { increment: 1 } },
    });
  }
  if (transaction) return move(transaction);
  return writeStudio(studioId, move);
}

export async function restoreTrash(studioId: string, trashKey: string) {
  return writeStudio(studioId, async (database) => {
    const project = await database.project.findUnique({ where: { studioId_trashKey: { studioId, trashKey } } });
    if (!project) return { status: "missing" } as const;
    const slot = activeSlot(project.publicId);
    if (await database.project.findUnique({ where: { studioId_slot: { studioId, slot } } })) return { status: "conflict" } as const;
    const updated = await database.project.update({
      where: { id: project.id }, data: { trashKey: null, trashedAt: null, slot, revision: { increment: 1 } },
    });
    const restored = await projectDetails(database, updated);
    return { status: "restored", restored } as const;
  });
}

export async function purgeTrash(studioId: string, trashKey?: string, confirm = false) {
  return writeStudio(studioId, async (database) => {
    const projects = await database.project.findMany({
      where: { studioId, trashKey, trashedAt: { not: null } },
      include: { files: { include: { artifact: { select: { bytes: true } } } } },
    });
    if (confirm) {
      const ids = projects.map((project) => project.id);
      await database.stepState.updateMany({ where: { projectId: { in: ids } }, data: { activeNumber: null } });
      await database.project.deleteMany({ where: { studioId, id: { in: ids } } });
    }
    return projects;
  });
}

export async function sourceProjectForDuplicate(database: ProjectDatabase, studioId: string, publicId: string) {
  const project = await scopedProject(database, studioId, publicId);
  if (!project) return null;
  const files = await database.projectArtifact.findMany({ where: { projectId: project.id } });
  const steps = [];
  for (const step of project.steps) {
    let active = null;
    if (step.activeNumber) {
      const version = await database.stepVersion.findUniqueOrThrow({ where: { stepId_number: { stepId: step.id, number: step.activeNumber } } });
      const units = await database.stepVersionUnit.findMany({ where: { versionId: version.id } });
      const files = await database.versionArtifact.findMany({ where: { versionId: version.id } });
      active = { ...version, units, files };
    }
    steps.push({ ...step, active });
  }
  return { ...project, steps, files };
}

export function getVersion(projectId: string, key: StepKey, number: number, database: ProjectDatabase = getPrisma()) {
  return database.stepVersion.findFirst({
    where: { step: { projectId, key }, number }, include: { units: true },
  });
}

export function getVersions(projectId: string, key: StepKey, detail: boolean) {
  const where = { step: { projectId, key } };
  const orderBy = { number: "asc" } as const;
  if (detail) return getPrisma().stepVersion.findMany({ where, orderBy, include: { units: true } });
  return getPrisma().stepVersion.findMany({
    where, orderBy, select: { number: true, createdAt: true, signature: true, summary: true, _count: { select: { units: true } } },
  });
}

export async function touchProject(database: ProjectDatabase, projectId: string): Promise<void> {
  await database.project.update({ where: { id: projectId }, data: { revision: { increment: 1 } } });
}

export function saveProjectFields(database: ProjectDatabase, projectId: string, data: Prisma.ProjectUncheckedUpdateInput) {
  return database.project.update({ where: { id: projectId }, data });
}

export function saveStepFields(database: ProjectDatabase, stepId: string, data: Prisma.StepStateUncheckedUpdateInput) {
  return database.stepState.update({ where: { id: stepId }, data });
}

export async function saveLiveUnits(database: ProjectDatabase, stepId: string, units: Omit<Prisma.StepUnitCreateManyInput, "stepId">[], replace = false) {
  if (replace) await database.stepUnit.deleteMany({ where: { stepId } });
  if (units.length) await database.stepUnit.createMany({ data: units.map((unit) => ({ ...unit, stepId })) });
}

export async function saveStepVersion(
  database: ProjectDatabase, version: Prisma.StepVersionUncheckedCreateInput,
  units: Omit<Prisma.StepVersionUnitCreateManyInput, "versionId">[],
  files: { path: string; artifactId: string }[],
): Promise<void> {
  const stored = await database.stepVersion.create({ data: version });
  if (units.length) await database.stepVersionUnit.createMany({
    data: units.map((unit) => ({ ...unit, versionId: stored.id })),
  });
  if (files.length) await database.versionArtifact.createMany({
    data: files.map(({ path, artifactId }) => ({ versionId: stored.id, path, artifactId })),
  });
}

export async function attachProjectFile(database: ProjectDatabase, projectId: string, path: string, artifactId: string): Promise<boolean> {
  const existing = await database.projectArtifact.findUnique({ where: { projectId_path: { projectId, path } } });
  if (existing) return existing.artifactId === artifactId;
  await database.projectArtifact.create({ data: { projectId, artifactId, path } });
  return true;
}

export function findWorkshop(database: ProjectDatabase, studioId: string, publicId: string) {
  return database.project.findFirst({ where: { studioId, slot: activeSlot(publicId), workshop: true }, select: { id: true } });
}

export function findProjectStep(database: ProjectDatabase, projectId: string, key: string) {
  return database.stepState.findUnique({ where: { projectId_key: { projectId, key } } });
}

export function previewProjectFor(studioId: string, presetKey: string) {
  return writeStudio(studioId, async (database) => {
    const preset = await findActivePreset(database, studioId, presetKey);
    if (!preset || preset.type !== "canal") return null;
    const origin = asJsonObject(asJsonObject(preset.data).origen ?? {});
    const pinned = String(origin.taller ?? "");
    if (pinned) {
      const workshop = await database.project.findFirst({ where: { studioId, slot: activeSlot(pinned), workshop: true } });
      if (workshop) return workshop.publicId;
    }
    const existing = await database.project.findFirst({ where: { studioId, presetId: preset.id, workshop: true, trashedAt: null } });
    if (existing) return existing.publicId;
    const project = await insertProject(database, studioId, `Vista previa ${preset.name}`.slice(0, 100),
      { taller_de_preset: true }, {}, preset.id);
    await saveProjectFields(database, project.id, { workshop: true });
    return project.publicId;
  });
}
