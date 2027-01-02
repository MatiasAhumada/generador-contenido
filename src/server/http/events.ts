import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import { SSE_HEARTBEAT_MS, SSE_POLL_MS } from "@/constants/jobs.constant";
import { authenticatedStudio } from "@/server/services/access.service";
import { asJsonObject } from "@/server/domain/json";
import { jobInfo } from "@/server/services/job.service";
import { jobEvents } from "@/server/repository/job.repository";

const lastEvent = z.coerce.number().int().min(0).max(2_147_483_647);
const headers = { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform",
  "X-Accel-Buffering": "no", Connection: "keep-alive" };
const text = new TextEncoder();

interface EventUpdate {
  frames: string[];
  ended?: boolean;
}

export function streamEvents(
  request: Request, studioId: string, updates: () => Promise<EventUpdate>, pollMs = SSE_POLL_MS,
): Response {
  const abort = new AbortController();
  const signal = AbortSignal.any([request.signal, abort.signal]);
  let lastBeat = Date.now();
  let started = false;
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        while (!signal.aborted) {
          if (!started) {
            started = true;
            controller.enqueue(text.encode(": conectado\n\n"));
            return;
          }
          const { frames, ended } = await updates();
          signal.throwIfAborted();
          if (frames.length) {
            controller.enqueue(text.encode(frames.join("")));
            if (ended) controller.close();
            return;
          }
          if (ended) {
            controller.close();
            return;
          }
          if (Date.now() - lastBeat >= SSE_HEARTBEAT_MS) {
            const session = await authenticatedStudio(request, false);
            if (session.studioId !== studioId) {
              controller.close();
              return;
            }
            lastBeat = Date.now();
            controller.enqueue(text.encode(": latido\n\n"));
            return;
          }
          await delay(pollMs, undefined, { signal });
        }
        if (!abort.signal.aborted) controller.close();
      } catch {
        if (!abort.signal.aborted) controller.close();
      }
    },
    cancel() { abort.abort(); },
  });
  return new Response(body, { headers });
}

export async function jobStream(request: Request, studioId: string, id: string): Promise<Response> {
  const initial = await jobInfo(studioId, id);
  const uri = new URL(request.url);
  let cursor = lastEvent.parse(request.headers.get("last-event-id") ?? uri.searchParams.get("desde") ?? "0");
  const resumed = lastEvent.safeParse(asJsonObject(initial.payload).resumeAfter);
  if (resumed.success) cursor = Math.max(cursor, resumed.data);
  return streamEvents(request, studioId, async () => {
    const rows = await jobEvents(studioId, id, cursor);
    if (rows.length) {
      cursor = rows.at(-1)?.sequence ?? cursor;
      return { frames: rows.map((item) => `id: ${item.sequence}\nevent: ${item.event}\ndata: ${JSON.stringify(item.data)}\n\n`),
        ended: rows.some((row) => row.event === "fin") };
    }
    const job = await jobInfo(studioId, id);
    return { frames: [], ended: Boolean(job.endedAt && cursor >= job.sequence) };
  });
}
