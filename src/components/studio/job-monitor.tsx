"use client";

import { useState } from "react";
import Link from "next/link";
import { cva } from "class-variance-authority";
import { z } from "zod";
import { Activity, ArrowLeft, ArrowUpRight, OctagonX, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, Badge, Empty, Progress, Spinner } from "@/components/ui/feedback";
import { JOB_PROJECT_TABS, JOB_STATUS_HINTS, JOB_STATUS_LABELS, JOB_STEP_LABELS, JOB_WORK_LABELS } from "@/constants/job-ui.constant";
import { isActive, useJob } from "@/hooks/use-job";
import { apiMessage, displayDate, idPath, localMedia, mutateApi, type StudioJob } from "./api";
import { StudioPageHeader } from "./page-header";

export { isActive } from "@/hooks/use-job";
export const stepLabels = JOB_STEP_LABELS;
const cancellationSchema = z.object({ trabajo_id: z.uuid(), cancelacion_pedida: z.boolean(), estado: z.string() });
const statusVariants = cva("w-fit shrink-0", { variants: { state: {
  queued: "border-border bg-muted text-muted-foreground", running: "border-ring/30 bg-accent text-accent-foreground",
  succeeded: "border-success/30 bg-success-surface text-success", failed: "border-destructive/30 bg-danger-surface text-destructive",
  canceled: "border-border bg-muted text-muted-foreground", review: "border-warning/30 bg-warning/10 text-warning",
} } });
const statusState = z.enum(["queued", "running", "succeeded", "failed", "canceled", "review"]);

export function workTitle(job: StudioJob) {
  if (job.nombre === "step" && job.paso) return JOB_STEP_LABELS[job.paso] ?? "Generación por etapa";
  return JOB_WORK_LABELS[job.nombre] ?? "Trabajo";
}
export function JobStatus({ job }: { job: StudioJob }) {
  const state = statusState.safeParse(job.estado_interno).data;
  return <Badge className={statusVariants({ state })}>{JOB_STATUS_LABELS[job.estado_interno] ?? job.estado}</Badge>;
}
export function jobProjectUrl(job: StudioJob) {
  return `/proyecto/${idPath(job.proyecto)}?tab=${JOB_PROJECT_TABS[job.paso ?? ""] ?? "material"}`;
}

export function JobMonitor({ id, initial, onTerminal, standalone = false }: { id: string; initial?: StudioJob; onTerminal?: (job: StudioJob) => void; standalone?: boolean }) {
  const { job, connection, error, retry } = useJob(id, initial, onTerminal);
  const [cancelPending, setCancelPending] = useState(false);
  const [cancelError, setCancelError] = useState("");
  const [requested, setRequested] = useState(false);
  async function cancel() {
    if (cancelPending || requested) return;
    setCancelPending(true); setCancelError("");
    try { await mutateApi("PATCH", `/api/trabajos/${idPath(id)}`, cancellationSchema, { estado: "cancelado" }); setRequested(true); }
    catch (failure) { setCancelError(apiMessage(failure)); }
    finally { setCancelPending(false); }
  }
  if (!job) return <Card variant="panel"><CardContent><div className="flex flex-col items-start gap-4">{error ? <><Alert>{error}</Alert><Button variant="outline" onClick={retry}><RotateCcw data-icon="inline-start" />Reintentar trabajo</Button></> : <p role="status" className="flex items-center gap-2 text-sm"><Spinner />Consultando el trabajo…</p>}</div></CardContent></Card>;
  const audio = localMedia.safeParse(job.resultado?.pista).data;
  const resultAvailable = job.estado_interno === "succeeded" && Boolean(job.resultado?.descarga);
  return <section aria-label="Progreso del trabajo" className="min-w-0"><Card variant="panel" className="gap-6">
    <CardHeader><div className="flex flex-wrap items-start justify-between gap-4"><CardTitle><h2 className="flex items-center gap-2 text-xl"><Activity className="size-5 shrink-0 text-muted-foreground" />{workTitle(job)}</h2></CardTitle><div className="flex flex-wrap gap-2"><JobStatus job={job} />{job.simulado && <Badge>IA simulada</Badge>}</div></div>
      <CardDescription>{JOB_STATUS_HINTS[job.estado_interno]}</CardDescription></CardHeader>
    <CardContent className="flex min-w-0 flex-col gap-6">
      <div className="flex flex-col gap-3"><div className="flex items-center justify-between gap-3"><p className="text-sm font-medium">{JOB_STEP_LABELS[job.paso ?? ""] ?? "Progreso del trabajo"}</p><span className="compact-mono text-sm font-semibold">{Math.round(job.progreso * 100)}%</span></div><Progress value={job.progreso} label="Progreso observado" /><p role="status" className="break-words text-sm text-muted-foreground [overflow-wrap:anywhere]">{job.mensaje}</p></div>
      {connection && isActive(job) && <Alert tone="info">Reconectando a los eventos. Consultando el estado del trabajo…</Alert>}
      {(error || cancelError) && <Alert>{cancelError || error}</Alert>}
      {error && <div><Button variant="outline" onClick={retry}>Reintentar trabajo</Button></div>}
      {job.requiere_revision && <Alert tone="info">Revisá el consumo del proyecto antes de repetir una llamada al proveedor.</Alert>}
      <div className="flex flex-wrap gap-3">
        {isActive(job) && <Button type="button" variant="outline" disabled={requested || job.cancelar || cancelPending} onClick={() => void cancel()}>{cancelPending ? <Spinner /> : <OctagonX data-icon="inline-start" />}{requested || job.cancelar ? "Cancelación solicitada" : "Cancelar trabajo"}</Button>}
        {!standalone && <Button asChild variant="ghost"><Link href={`/trabajo/${idPath(id)}`}>Ver trabajo<ArrowUpRight data-icon="inline-end" /></Link></Button>}
        {standalone && job.proyecto && <Button asChild variant={resultAvailable ? "default" : "outline"}><Link href={jobProjectUrl(job)}>{resultAvailable ? "Abrir resultado" : "Volver al proyecto"}<ArrowUpRight data-icon="inline-end" /></Link></Button>}
      </div>
      {audio && job.nombre === "preview" && <audio aria-label="Escuchar muestra de voz" controls preload="metadata" src={audio} className="w-full" />}
    </CardContent>
  </Card></section>;
}

export function JobDetail({ job, projectName }: { job: StudioJob; projectName: string }) {
  return <div className="flex min-w-0 flex-col gap-8"><Button asChild variant="ghost" size="sm" className="w-fit"><Link href="/trabajos"><ArrowLeft data-icon="inline-start" />Trabajos</Link></Button>
    <StudioPageHeader title={projectName || workTitle(job)} eyebrow="TRABAJO DE PRODUCCIÓN" description={`Iniciado el ${displayDate(job.inicio * 1000)}. El estado se conserva aunque salgas del estudio.`} />
    <JobMonitor id={job.id} initial={job} standalone />
  </div>;
}
export function JobEmpty({ active = false }: { active?: boolean }) {
  return <Empty icon={<Activity />} title={active ? "No hay trabajos en curso" : "No hay trabajos"} hint={active ? "Los trabajos activos aparecerán acá. Podés consultar el historial en Todos." : "Los trabajos de generación y sus resultados aparecen acá."} />;
}
