"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Alert, Badge, Progress, Spinner } from "@/components/ui/feedback";
import { JOB_UI_TIMING } from "@/constants/job-ui.constant";
import { apiMessage, displayDate, idPath, jobsSchema, readApi, type StudioJob } from "./api";
import { isActive, JobEmpty, JobStatus, workTitle } from "./job-monitor";
import { StudioPageHeader } from "./page-header";

export function JobsList({ initial, names, simulated }: { initial: StudioJob[]; names: Record<string, string>; simulated: boolean }) {
  const [jobs, setJobs] = useState(initial);
  const [filter, setFilter] = useState("all");
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState("");
  async function refresh(signal?: AbortSignal) {
    try { const result = await readApi("/api/trabajos", jobsSchema, signal); if (!signal?.aborted) { setJobs(result.trabajos); setError(""); } }
    catch (failure) { if (!signal?.aborted) setError(apiMessage(failure)); }
  }
  useEffect(() => {
    const abort = new AbortController();
    const timer = window.setInterval(() => { void refresh(abort.signal); }, JOB_UI_TIMING.listPollMs);
    return () => { abort.abort(); window.clearInterval(timer); };
  }, []);
  async function manualRefresh() {
    if (refreshing) return;
    setRefreshing(true); setNotice("");
    await refresh();
    setRefreshing(false); setNotice("Consulta de trabajos finalizada.");
  }
  const active = jobs.filter(isActive);
  function entries() {
    if (filter === "active") return active;
    return jobs;
  }
  return <div className="flex min-w-0 flex-col gap-8">
    <StudioPageHeader title="Trabajos" description="Seguí la producción, revisá los resultados y retomá tus historias." actions={<div className="flex flex-wrap items-center gap-3">{simulated && <Badge>IA simulada</Badge>}<Button type="button" aria-label="Actualizar trabajos" variant="outline" disabled={refreshing} onClick={() => void manualRefresh()}>{refreshing ? <Spinner /> : <RefreshCw data-icon="inline-start" />}Actualizar</Button></div>} />
    {error && <Alert>{error}</Alert>}{notice && !error && <p role="status" className="text-sm text-muted-foreground">{notice}</p>}
    <Tabs value={filter} onValueChange={setFilter} className="flex min-w-0 flex-col gap-6">
      <TabsList aria-label="Filtrar trabajos" className="w-fit grid-cols-2"><TabsTrigger value="all">Todos ({jobs.length})</TabsTrigger><TabsTrigger value="active">En curso ({active.length})</TabsTrigger></TabsList>
      {["all", "active"].map((value) => <TabsContent key={value} value={value}>
        {entries().length ? <ul aria-label="Lista de trabajos" className="flex min-w-0 flex-col gap-4">{entries().map((job) => <li key={job.id} className="min-w-0">
          <Card variant="interactive" className="relative min-w-0 gap-4"><CardHeader><div className="flex flex-col items-start justify-between gap-3 sm:flex-row"><div className="w-full min-w-0 sm:w-auto sm:flex-1"><CardTitle><h2 className="text-lg"><Link href={`/trabajo/${idPath(job.id)}`} aria-label={`${workTitle(job)} · ${names[job.proyecto] || job.proyecto || "Estudio"}`} className="flex items-start gap-3 after:absolute after:inset-0 after:rounded-xl"><span className="min-w-0 break-words [overflow-wrap:anywhere]">{names[job.proyecto] || job.proyecto || "Estudio"}</span><ArrowUpRight className="mt-1 size-4 shrink-0 text-muted-foreground" /></Link></h2></CardTitle><CardDescription className="mt-2">{workTitle(job)} · {displayDate(job.inicio * 1000)}</CardDescription></div><JobStatus job={job} /></div></CardHeader>
          <CardContent className="flex min-w-0 flex-col gap-3"><p className="break-words text-sm text-muted-foreground [overflow-wrap:anywhere]">{job.mensaje}</p>{isActive(job) && <div className="flex items-center gap-3"><Progress label={`Progreso de ${names[job.proyecto] || job.proyecto}`} value={job.progreso} /><span className="compact-mono shrink-0 text-xs">{Math.round(job.progreso * 100)}%</span></div>}{job.simulado && <div><Badge>IA simulada</Badge></div>}</CardContent>
          </Card>
        </li>)}</ul> : <JobEmpty active={value === "active"} />}
      </TabsContent>)}
    </Tabs>
  </div>;
}
