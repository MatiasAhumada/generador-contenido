"use client";

import { useEffect, useState } from "react";
import { JOB_UI_TIMING } from "@/constants/job-ui.constant";
import { apiMessage, idPath, jobSchema, readApi, type StudioJob } from "@/components/studio/api";

export function isActive(job?: StudioJob) { return job?.estado_interno === "queued" || job?.estado_interno === "running"; }

export function useJob(id: string, initial: StudioJob | undefined, onTerminal?: (job: StudioJob) => void) {
  const [current, setCurrent] = useState(initial);
  const [connection, setConnection] = useState(false);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (initial && !isActive(initial)) return;
    let ended = false;
    let reading = false;
    const abort = new AbortController();
    const endpoint = `/api/trabajos/${idPath(id)}`;
    const stream = new EventSource(`${endpoint}/eventos`);
    function accept(next: StudioJob) {
      if (ended) return;
      setCurrent(next); setError("");
      if (!isActive(next)) { ended = true; stream.close(); setConnection(false); onTerminal?.(next); }
    }
    async function poll() {
      if (ended || reading) return;
      reading = true;
      try { accept(await readApi(endpoint, jobSchema, abort.signal)); }
      catch (failure) { if (!abort.signal.aborted && !ended) setError(apiMessage(failure)); }
      finally { reading = false; }
    }
    const receive = (event: MessageEvent<string>) => {
      try { const parsed = jobSchema.safeParse(JSON.parse(event.data)); if (parsed.success) accept(parsed.data); }
      catch { void poll(); }
    };
    stream.addEventListener("progreso", receive); stream.addEventListener("fin", receive);
    stream.onopen = () => setConnection(false);
    stream.onerror = () => { if (!ended) { setConnection(true); void poll(); } };
    void poll();
    const timer = window.setInterval(() => { void poll(); }, JOB_UI_TIMING.detailPollMs);
    return () => { ended = true; abort.abort(); stream.close(); window.clearInterval(timer); };
  }, [id, initial, onTerminal, revision]);
  return { job: current, connection, error, retry: () => { setError(""); setRevision((previous) => previous + 1); } };
}
