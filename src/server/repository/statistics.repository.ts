import { getPrisma } from "@/lib/prisma";
import { writeStudio } from "./studio.repository";

export function observations(studioId: string, step?: string, project?: string) {
  return getPrisma().jobObservation.findMany({ where: { step, job: { studioId, projectKey: project } },
    include: { job: { select: { payload: true, projectKey: true } }, rating: true }, orderBy: { createdAt: "desc" }, take: 1000 });
}

export function legacyObservations(studioId: string) {
  return getPrisma().studioJournal.findMany({ where: { studioId, kind: "estadistica" },
    select: { position: true, data: true }, orderBy: { position: "asc" }, take: 5000 });
}

export function storeRating(studioId: string, jobId: string, step: string, value: number, note: string) {
  return writeStudio(studioId, async (database) => {
    const recording = await database.jobObservation.findFirst({ where: { jobId, step, job: { studioId } }, select: { jobId: true } });
    if (!recording) return null;
    return database.adjustmentRating.upsert({ where: { jobId_step: { jobId, step } },
      create: { jobId, step, studioId, value, note }, update: { value, note } });
  });
}
