"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, Progress } from "@/components/ui/feedback";
import { apiMessage, displayDate, idPath, jobsSchema, readApi, type StudioJob } from "./api";
import { isActive, JobEmpty, JobStatus, workTitle } from "./job-monitor";

export function JobsList({ initial, names }: { initial: StudioJob[]; names: Record<string, string> }) {
  const [jobs, setJobs] = useState(initial);
  const [onlyActive, setOnlyActive] = useState(false);
  const [error, setError] = useState("");
  async function refresh(signal?: AbortSignal) {
    try { setJobs((await readApi("/api/trabajos", jobsSchema, signal)).trabajos); setError(""); }
    catch (failure) { if (!signal?.aborted) setError(apiMessage(failure)); }
  }

  useEffect(() => {
    const abort = new AbortController();
    const timer = window.setInterval(() => { void refresh(abort.signal); }, 4200);
    return () => { abort.abort(); window.clearInterval(timer); };
  }, []);
  const visible = onlyActive ? jobs.filter(isActive) : jobs;

  return <div className="flex flex-col gap-5">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div><h1 className="text-3xl font-extrabold tracking-[-.055em]">Trabajos</h1><p className="mt-2 text-sm text-muted-foreground">Progreso, resultados y cancelaciones del estudio.</p></div>
      <Button type="button" aria-label="Actualizar trabajos" title="Actualizar" variant="outline" size="icon" onClick={() => void refresh()}><RefreshCw /></Button>
    </header>
    <div className="flex gap-2" aria-label="Filtrar trabajos">
      <Button type="button" variant={onlyActive ? "outline" : "secondary"} size="sm" aria-pressed={!onlyActive} onClick={() => setOnlyActive(false)}>Todos</Button>
      <Button type="button" variant={onlyActive ? "secondary" : "outline"} size="sm" aria-pressed={onlyActive} onClick={() => setOnlyActive(true)}>En curso</Button>
    </div>
    {error && <Alert>{error}</Alert>}
    {visible.length ? <ul className="surface divide-y overflow-hidden">
      {visible.map((job) => <li key={job.id}>
        <Link href={`/trabajo/${idPath(job.id)}`} className="grid gap-3 px-4 py-4 hover:bg-muted/50 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:px-5">
          <div className="min-w-0"><h2 className="flex items-center gap-2 font-extrabold">{workTitle(job)} <ArrowUpRight className="size-3.5 shrink-0 text-muted-foreground" /></h2>
            <p className="mt-1 break-words text-xs text-muted-foreground">{names[job.proyecto] ?? (job.proyecto || "Estudio")} · {displayDate(job.inicio * 1000)}</p>
            {isActive(job) && <div className="mt-3 max-w-68"><Progress label="Progreso del trabajo" value={job.progreso} /></div>}</div>
          <div className="justify-self-start sm:justify-self-end"><JobStatus job={job} /></div>
        </Link>
      </li>)}
    </ul> : <JobEmpty />}
  </div>;
}
