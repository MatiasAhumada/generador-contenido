import { createHash } from "node:crypto";
import { ACTIVE_STATES, SIGNAL_FOR_MESSAGES } from "@/constants/jobs.constant";
import { getPrisma } from "@/lib/prisma";
import { providerMode } from "@/server/config/worker";
import type { JobClaim } from "@/server/domain/job";
import type { JsonObject } from "@/server/domain/json";
import { ApiError } from "@/server/errors/api-error";
import { JobStopped } from "@/server/errors/job-errors";
import { notFound } from "@/server/http/route";
import { appendEvent, insertJob, withLease } from "./job.repository";
import { writeStudio } from "./studio.repository";

const MAX_TURNS = 100;

export function createChat(studioId: string) {
  return writeStudio(studioId, async (database) => {
    const open = await database.assistantChat.count({ where: { studioId, closedAt: null } });
    if (open >= 50) throw new ApiError(409, "ASSISTANT_LIMIT", "Cerrá una charla antes de abrir otra.");
    return database.assistantChat.create({ data: { studioId } });
  });
}

export function chatDetails(studioId: string, id: string) {
  return getPrisma().assistantChat.findFirst({ where: { id, studioId, closedAt: null },
    include: { turns: { include: { job: true }, orderBy: { number: "asc" } } } });
}

export function queueAssistant(studioId: string, id: string, data: { question: string; context: JsonObject; projectKey?: string },
  adjustment: { model: string; effort: string }) {
  return writeStudio(studioId, async (database) => {
    const chat = await database.assistantChat.findFirst({ where: { id, studioId, closedAt: null } }) ?? notFound();
    const last = await database.assistantTurn.findFirst({ where: { chatId: id }, orderBy: { number: "desc" }, include: { job: true } });
    if (last?.job.state === "queued" || last?.job.state === "running") throw new ApiError(409, "CHAT_BUSY", "La charla ya está procesando un mensaje.");
    const pending = await database.job.count({ where: { studioId, kind: "assistant", state: { in: [...ACTIVE_STATES] } } });
    if (pending >= 3) throw new ApiError(409, "ASSISTANT_LIMIT", "El estudio ya tiene tres respuestas pendientes.");
    const number = (last?.number ?? 0) + 1;
    if (number > MAX_TURNS) throw new ApiError(409, "CHAT_FULL", "Esta charla llegó a su límite de turnos.");
    const job = await insertJob(database, {
      studioId, kind: "assistant", projectKey: "", steps: ["asistente"], phase: "asistente", estimatedMs: 20_000,
      usesCodex: true, message: SIGNAL_FOR_MESSAGES.queued,
      inputHash: createHash("sha256").update(`${id}:${number}`).digest("hex"),
      payload: { providerMode: providerMode(), adjustment, stageMs: [20_000], effectiveVoice: {}, estimatedUsd: "0", rateUsd: null, title: "Asistente" },
    });
    await database.assistantTurn.create({ data: { chatId: chat.id, number, jobId: job.id, ...data } });
    await database.assistantChat.update({ where: { id }, data: { updatedAt: new Date() } });
    return job.id;
  });
}

export function closeAssistantChat(studioId: string, id: string) {
  return writeStudio(studioId, async (database) => {
    const chat = await database.assistantChat.findFirst({ where: { id, studioId, closedAt: null },
      include: { turns: { select: { jobId: true } } } }) ?? notFound();
    await database.assistantChat.delete({ where: { id } });
    await database.job.deleteMany({ where: { studioId, kind: "assistant", id: { in: chat.turns.map((turn) => turn.jobId) } } });
  });
}

export function assistantInput(claim: JobClaim) {
  return withLease(claim, async (database, job) => {
    const turn = await database.assistantTurn.findUnique({ where: { jobId: job.id }, include: { chat: true } });
    if (!turn || turn.chat.studioId !== claim.studioId || turn.chat.closedAt) throw new JobStopped();
    const previous = await database.assistantTurn.findMany({ where: { chatId: turn.chatId, number: { lt: turn.number }, job: { state: "succeeded" } },
      include: { job: { select: { result: true } } }, orderBy: { number: "desc" }, take: 8 });
    return { job, turn, previous: previous.reverse() };
  });
}

export function completeAssistant(claim: JobClaim, answer: string) {
  return withLease(claim, async (database, job) => {
    const turn = await database.assistantTurn.findUnique({ where: { jobId: job.id }, include: { chat: true } });
    if (!turn || turn.chat.closedAt || turn.chat.studioId !== claim.studioId) throw new JobStopped();
    await appendEvent(database, job, "fin", { state: "succeeded", progress: 10_000, cursor: 1,
      result: { texto: answer }, endedAt: new Date(), leaseId: null, leaseUntil: null, heartbeatAt: null, message: SIGNAL_FOR_MESSAGES.succeeded });
  });
}
