import { WorkerRevisionChanged } from "./revision";
import { setTimeout as wait } from "node:timers/promises";
import { SIGNAL_FOR_MESSAGES } from "@/constants/jobs.constant";
import { providerMode, workerConfig } from "@/server/config/worker";
import { jobPayload, verticalStep, type JobClaim } from "@/server/domain/job";
import { JobStopped, StageFailure } from "@/server/errors/job-errors";
import { loadGeneration, publishStage } from "@/server/repository/generation.repository";
import { claimJob, closeJob, heartbeat, relinquishJob, reportProgress } from "@/server/repository/job.repository";
import { runStage } from "@/server/pipeline/run-stage";
import { runAssistant } from "@/server/services/assistant.service";
import { publicJobFailure, recordJobDiagnostic } from "@/server/errors/job-diagnostic";

const STAGE_MESSAGES = {
  ingesta: "Leyendo el material", brief: "Calculando el brief", guion: "Redactando el guion",
  voz: "Preparando la voz", revision_audio: "Revisando el audio",
  assets: "Preparando las imágenes", callouts: "Componiendo los planos", render: "Montando el video",
};
type Settings = ReturnType<typeof workerConfig>;

async function keepLease(claim: JobClaim, settings: Settings, stopping: AbortSignal, abort: AbortController): Promise<void> {
  try {
    while (!stopping.aborted) {
      await wait(settings.heartbeatMs, undefined, { signal: stopping });
      if (!await heartbeat(claim, settings.leaseMs)) {
        abort.abort(new JobStopped());
        return;
      }
    }
  } catch {
    if (!stopping.aborted) abort.abort(new JobStopped());
  }
}

export async function executeJob(claim: JobClaim, settings: Settings, shutdown: AbortSignal): Promise<void> {
  const abort = new AbortController();
  const stopBeating = new AbortController();
  const signal = AbortSignal.any([shutdown, abort.signal]);
  const renewal = keepLease(claim, settings, stopBeating.signal, abort);
  let stage = "unknown";
  let phase = "load";
  try {
    if (claim.kind === "assistant") {
      stage = "assistant"; phase = "run";
      await runAssistant(claim, signal);
      return;
    }
    while (!signal.aborted) {
      const { project, job } = await loadGeneration(claim);
      const parsed = verticalStep.safeParse(job.steps[job.cursor]);
      if (!parsed.success) throw new StageFailure("INVALID_STAGE", "El trabajo no tiene una etapa ejecutable.");
      const step = parsed.data;
      stage = step; phase = "prepare";
      const payload = jobPayload.parse(job.payload);
      if (payload.providerMode !== providerMode()) throw new StageFailure("WORKER_MODE_MISMATCH", "El worker y el trabajo usan modos de proveedor diferentes.");
      const update = async (fraction: number, message: string) => {
        signal.throwIfAborted();
        await reportProgress(claim, step, ((job.cursor + Math.min(0.99, fraction)) * 10_000) / job.steps.length, message);
      };
      const began = Date.now();
      await update(0, STAGE_MESSAGES[step]);
      if (payload.providerMode === "fixture" && settings.fixtureDelayMs) {
        await wait(settings.fixtureDelayMs, undefined, { signal });
      }
      phase = "run";
      const result = await runStage({ claim, job, project, payload, signal, update }, step);
      signal.throwIfAborted();
      phase = "publish";
      await publishStage(claim, step, result, Date.now() - began);
      if (job.cursor + 1 >= job.steps.length) return;
      phase = "load";
    }
    throw new JobStopped();
  } catch (error) {
    if (shutdown.aborted) await relinquishJob(claim);
    else if (error instanceof JobStopped || abort.signal.aborted) await closeJob(claim, new StageFailure("LEASE_LOST", SIGNAL_FOR_MESSAGES.failed));
    else {
      await recordJobDiagnostic(error, claim.id, stage, phase);
      await closeJob(claim, publicJobFailure(error, stage, phase));
    }
  } finally {
    stopBeating.abort();
    await renewal;
  }
}

export async function runQueue(shutdown: AbortSignal, assertCurrent: () => Promise<void> = async () => {}): Promise<void> {
  const settings = workerConfig();
  while (!shutdown.aborted) {
    try {
      await assertCurrent();
      const claim = await claimJob(settings.leaseMs);
      if (claim) {
        await executeJob(claim, settings, shutdown);
        continue;
      }
    } catch (error) {
      if (error instanceof WorkerRevisionChanged) throw error;
      if (!shutdown.aborted) console.error("WORKER_QUEUE_UNAVAILABLE");
    }
    await wait(settings.pollMs, undefined, { signal: shutdown }).catch(() => {});
  }
}
