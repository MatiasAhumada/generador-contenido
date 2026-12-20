import type { Prisma } from "@/generated/prisma/client";
import { z } from "zod";
import { getPrisma } from "@/lib/prisma";
import { asJsonObject } from "@/server/domain/json";
import { restoreSnapshot, snapshot } from "@/server/domain/legacy-json";
import { moodboardAxis, moodboardKey, moodboardOrigin, moodboardRevision, MOODBOARD_AXES } from "@/server/domain/moodboard";
import { referenceIds } from "@/server/domain/visual";
import { conflict, notFound } from "@/server/http/route";
import { findProject, saveStepFields, touchProject, type ProjectDetails } from "./project.repository";
import { assertProjectIdle } from "./job.repository";
import { writeStudio } from "./studio.repository";

type Database = Prisma.TransactionClient;

async function keyForProject(database: Database, projectId: string, references: string[]) {
  const paths = [...new Set(references)];
  if (!paths.length) return "";
  const files = await database.projectArtifact.findMany({ where: { projectId, path: { in: paths } },
    include: { artifact: { select: { checksum: true } } } });
  if (files.length !== paths.length) return "";
  const checksums = new Map(files.map((file) => [file.path, file.artifact.checksum]));
  return moodboardKey(references.map((path) => checksums.get(path) ?? ""));
}

function mediaUrl(key: string, origin: string, axis: string) {
  return `/api/moodboard/${key}/${origin}/${axis}.webp`;
}

function entryList(entries: { axis: string; origin: string; request: string | null }[], key: string, origin: string) {
  return entries.filter((entry) => entry.origin === origin).sort((left, right) =>
    MOODBOARD_AXES.findIndex((axis) => axis.id === left.axis) - MOODBOARD_AXES.findIndex((axis) => axis.id === right.axis))
    .map((entry) => ({ eje: entry.axis, titulo: MOODBOARD_AXES.find((axis) => axis.id === entry.axis)?.title ?? entry.axis,
      peticion: entry.request, url: mediaUrl(key, origin, entry.axis) }));
}

export async function moodboardByKey(studioId: string, key: string, database: Database = getPrisma()) {
  if (!key) return null;
  return database.moodboard.findUnique({ where: { studioId_key: { studioId, key } }, include: { entries: { include: { artifact: true } } } });
}

export async function approvedMoodboard(studioId: string, key: string) {
  if (!key) return null;
  const board = await moodboardByKey(studioId, key);
  if (!board) return null;
  return { revision: board.revision, entries: board.entries.filter((entry) => entry.origin === "banco") };
}

export async function moodboardForProject(studioId: string, project: ProjectDetails, references: string[], database: Database = getPrisma()) {
  const key = await keyForProject(database, project.id, references);
  const board = await moodboardByKey(studioId, key, database);
  const entries = board?.entries ?? [];
  const approved = entryList(entries, key, "banco");
  const proposed = entryList(entries, key, "propuesta");
  const present = new Set([...approved, ...proposed].map((entry) => entry.eje));
  return { clave: key, referencias: references.length, revision: board?.revision ?? "", guia: board?.guide ?? "",
    aprobado: approved, propuesto: proposed, faltantes: MOODBOARD_AXES.filter((axis) => !present.has(axis.id)).map((axis) => axis.id) };
}

export function findMoodboardMedia(studioId: string, key: string, origin: string, axis: string) {
  return getPrisma().moodboardEntry.findFirst({
    where: { board: { studioId, key }, origin: moodboardOrigin.parse(origin), axis: moodboardAxis.parse(axis) },
    include: { artifact: true },
  });
}

export async function saveMoodboardProposal(database: Database, studioId: string, outputs: Record<string, unknown>, files: { name: string; checksum: string }[]) {
  const key = z.string().regex(/^[a-f0-9]{64}$/).safeParse(outputs.clave);
  if (!key.success) throw new Error("El moodboard no informó una clave válida.");
  const laminas = z.array(z.unknown()).safeParse(outputs.laminas);
  if (!laminas.success || !laminas.data.length) throw new Error("La propuesta de moodboard no contiene ejes.");
  const selected = laminas.data.map((entry) => {
    if (!entry || Array.isArray(entry) || Object.getPrototypeOf(entry) !== Object.prototype) throw new Error("La propuesta de moodboard no es válida.");
    const item = asJsonObject(entry);
    return { eje: moodboardAxis.parse(item.eje), nombre: String(item.nombre), peticion: String(item.peticion ?? "") };
  });
  const guide = z.string().safeParse(outputs.guia).data ?? "";
  const referenceCount = z.number().int().nonnegative().safeParse(outputs.referencias).data ?? 0;
  if (!guide.trim() || referenceCount < 3) throw new Error("La propuesta no conserva su guía o referencias reales.");
  const board = await database.moodboard.upsert({ where: { studioId_key: { studioId, key: key.data } },
    create: { studioId, key: key.data, guide, referenceCount }, update: { guide, referenceCount } });
  const names = new Map(files.map((file) => [file.name, file.checksum]));
  const checksums: string[] = [];
  for (const entry of selected) {
    const checksum = names.get(entry.nombre);
    if (!checksum) throw new Error("Falta una lámina de la propuesta de moodboard.");
    checksums.push(checksum);
  }
  const uniqueChecksums = [...new Set(checksums)];
  const artifacts = await database.mediaArtifact.findMany({ where: { studioId, checksum: { in: uniqueChecksums } } });
  const byChecksum = new Map(artifacts.map((artifact) => [artifact.checksum, artifact.id]));
  for (const entry of selected) {
    const checksum = names.get(entry.nombre);
    let artifactId: string | undefined;
    if (checksum) artifactId = byChecksum.get(checksum);
    if (!artifactId) throw new Error("Falta una lámina de la propuesta de moodboard.");
    await database.moodboardEntry.upsert({ where: { boardId_axis_origin: { boardId: board.id, axis: entry.eje, origin: "propuesta" } },
      create: { boardId: board.id, axis: entry.eje, origin: "propuesta", artifactId, request: entry.peticion || null },
      update: { artifactId, request: entry.peticion || null, createdAt: new Date() } });
  }
}

export function approveMoodboardForProject(studioId: string, pid: string, requestedAxes?: string[]) {
  return writeStudio(studioId, async (database) => {
    const project = await findProject(studioId, pid, database) ?? notFound();
    await assertProjectIdle(database, project.id);
    const step = project.steps.find((row) => row.key === "assets") ?? notFound();
    const references = referenceIds.safeParse(asJsonObject(step.params).referencias).data ?? [];
    const key = await keyForProject(database, project.id, references);
    const board = await moodboardByKey(studioId, key, database);
    if (!board) notFound();
    const proposed = board.entries.filter((entry) => entry.origin === "propuesta");
    let axes = proposed.map((entry) => moodboardAxis.parse(entry.axis));
    if (requestedAxes) axes = [...new Set(requestedAxes.map((axis) => moodboardAxis.parse(axis)))];
    if (!axes.length) conflict("No hay ejes pendientes para aprobar.");
    const selected = proposed.filter((entry) => axes.includes(moodboardAxis.parse(entry.axis)));
    if (selected.length !== axes.length) conflict("Alguno de los ejes seleccionados ya no está propuesto.");
    for (const entry of selected) {
      await database.moodboardEntry.upsert({ where: { boardId_axis_origin: { boardId: board.id, axis: entry.axis, origin: "banco" } },
        create: { boardId: board.id, axis: entry.axis, origin: "banco", artifactId: entry.artifactId, request: entry.request },
        update: { artifactId: entry.artifactId, request: entry.request, createdAt: new Date() } });
    }
    await database.moodboardEntry.deleteMany({ where: { boardId: board.id, origin: "propuesta", axis: { in: axes } } });
    const approved = await database.moodboardEntry.findMany({ where: { boardId: board.id, origin: "banco" }, include: { artifact: { select: { checksum: true } } } });
    const revision = moodboardRevision(approved.map((entry) => ({ axis: entry.axis, checksum: entry.artifact.checksum })));
    await database.moodboard.update({ where: { id: board.id }, data: { revision } });
    const projects = await database.project.findMany({ where: { studioId, trashedAt: null }, include: {
      steps: { where: { key: "assets" } }, files: { include: { artifact: { select: { checksum: true } } } },
    } });
    for (const candidate of projects) {
      const assets = candidate.steps[0];
      if (!assets) continue;
      const candidateParams = asJsonObject(assets.params);
      const candidateRefs = referenceIds.safeParse(candidateParams.referencias).data ?? [];
      if (!candidateRefs.length) continue;
      const fileChecksums = new Map(candidate.files.map((file) => [file.path, file.artifact.checksum]));
      const candidateKey = moodboardKey(candidateRefs.map((path) => fileChecksums.get(path) ?? ""));
      if (candidateKey !== key || candidateParams.moodboardRevision === revision) continue;
      const params = snapshot({ ...restoreSnapshot(candidateParams, assets.paramsExact), moodboardRevision: revision });
      await saveStepFields(database, assets.id, { params: params.json, paramsExact: params.exact });
      await touchProject(database, candidate.id);
    }
    return { clave: key, revision, aprobados: axes };
  });
}
