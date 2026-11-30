"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Activity, ArrowLeft, ExternalLink, OctagonX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, Badge, Empty, Progress, Spinner } from "@/components/ui/feedback";
import { apiMessage, displayDate, idPath, jobSchema, jsonMap, localMedia, mutateApi, readApi, type StudioJob } from "./api";

export const stepLabels: Record<string, string> = { ingesta: "Material", brief: "Brief", guion: "Guion", voz: "Voz", revision_audio: "Revisión de audio",
  assets: "Imágenes", callouts: "Composición", render: "Montaje", asistente: "Asistente" };

const workLabels: Record<string, string> = { pipeline: "Generación del video", step: "Generación por etapa", preview: "Muestra de voz", rewrite: "Reescritura",
  rerecord: "Regrabación", "voice-design": "Diseño de voz", "style-guide": "Guía de estilo", "catalog-design": "Catálogo visual", moodboard: "Moodboard",
  "visual-proposal": "Propuesta visual", assistant: "Consulta al asistente" };

export function workTitle(job: StudioJob) {
  if (job.nombre === "step" && job.paso) return stepLabels[job.paso] ?? "Generación por etapa";
  return workLabels[job.nombre] ?? "Trabajo";
}

export function isActive(job?: StudioJob) { return job?.estado_interno === "queued" || job?.estado_interno === "running"; }

export function JobStatus({ job }: { job: StudioJob }) {
  const variant: Record<string, string> = { queued: "border-border bg-muted text-muted-foreground", running: "border-ring/30 bg-accent text-accent-foreground",
    succeeded: "border-[var(--success)]/25 bg-[var(--success)]/8 text-[var(--success)]", failed: "border-destructive/25 bg-destructive/10 text-destructive",
    canceled: "border-border bg-muted text-muted-foreground", review: "border-[var(--warning)]/30 bg-[var(--warning)]/8 text-[var(--warning)]" };
  const labels: Record<string, string> = { queued: "En cola", running: "En ejecución", succeeded: "Listo", failed: "Error", canceled: "Cancelado", review: "Requiere revisión" };
  return <Badge className={variant[job.estado_interno]}>{labels[job.estado_interno] ?? job.estado}</Badge>;
}

function useJob(id: string, initial: StudioJob | undefined, onTerminal?: (job: StudioJob) => void) {
  const [current, setCurrent] = useState(initial);
  const [connection, setConnection] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (initial && !isActive(initial)) return;
    let ended = false;
    const abort = new AbortController();
    const endpoint = `/api/trabajos/${idPath(id)}`;
    const stream = new EventSource(`${endpoint}/eventos`);
    function accept(next: StudioJob) {
      if (ended) return;
      setCurrent(next);
      setError("");
      if (!isActive(next)) {
        ended = true;
        stream.close();
        setConnection(false);
        onTerminal?.(next);
      }
    }
    async function poll() {
      if (ended) return;
      try { accept(await readApi(endpoint, jobSchema, abort.signal)); }
      catch (failure) { if (!abort.signal.aborted && !ended) setError(apiMessage(failure)); }
    }
    const receive = (event: MessageEvent<string>) => {
      try {
        const parsed = jobSchema.safeParse(JSON.parse(event.data));
        if (parsed.success) accept(parsed.data);
      } catch { void poll(); }
    };
    stream.addEventListener("progreso", receive);
    stream.addEventListener("fin", receive);
    stream.onopen = () => setConnection(false);
    stream.onerror = () => { if (!ended) { setConnection(true); void poll(); } };
    void poll();
    const timer = window.setInterval(() => { void poll(); }, 5000);
    return () => { ended = true; abort.abort(); stream.close(); window.clearInterval(timer); };
  }, [id, initial, onTerminal]);

  return { job: current, connection, error };
}

export function JobMonitor({ id, initial, onTerminal, standalone = false }: { id: string; initial?: StudioJob; onTerminal?: (job: StudioJob) => void; standalone?: boolean }) {
  const { job, connection, error } = useJob(id, initial, onTerminal);
  const [cancelPending, setCancelPending] = useState(false);
  const [cancelError, setCancelError] = useState("");
  const [requested, setRequested] = useState(false);

  async function cancel() {
    setCancelPending(true);
    setCancelError("");
    try {
      await mutateApi("PATCH", `/api/trabajos/${idPath(id)}`, jsonMap, { estado: "cancelado" });
      setRequested(true);
    } catch (failure) { setCancelError(apiMessage(failure)); }
    finally { setCancelPending(false); }
  }

  if (!job) {
    if (error) return <Alert>{error}</Alert>;
    return <Alert tone="info"><span className="flex items-center gap-2"><Spinner /> Consultando el trabajo…</span></Alert>;
  }

  const audio = localMedia.safeParse(job.resultado?.pista).data;
  const download = localMedia.safeParse(job.resultado?.descarga).data;
  return <section className="surface flex flex-col gap-3 p-4 sm:p-5" aria-label="Progreso del trabajo">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0"><h2 className="flex items-center gap-2 font-extrabold"><Activity className="size-4 text-accent-foreground" />{workTitle(job)}</h2>
        <p className="mt-1 break-words text-sm text-muted-foreground" aria-live="polite">{job.mensaje}</p></div>
      <JobStatus job={job} />
    </div>
    <div className="flex items-center gap-3"><Progress value={job.progreso} label="Progreso observado" /><span className="compact-mono w-11 shrink-0 text-right text-xs text-muted-foreground">{Math.round(job.progreso * 100)}%</span></div>
    {connection && <p className="text-xs text-muted-foreground">Reconectando a los eventos. Consultando el estado del trabajo…</p>}
    {(error || cancelError) && <Alert>{cancelError || error}</Alert>}
    <div className="flex flex-wrap gap-2">
      {isActive(job) && <Button type="button" variant="outline" size="sm" disabled={requested || job.cancelar || cancelPending} onClick={() => void cancel()}>
        {cancelPending ? <Spinner /> : <OctagonX data-icon="inline-start" />}{requested || job.cancelar ? "Cancelación solicitada" : "Cancelar trabajo"}
      </Button>}
      {!standalone && <Button asChild variant="ghost" size="sm"><Link href={`/trabajo/${idPath(id)}`}>Ver trabajo<ExternalLink data-icon="inline-end" /></Link></Button>}
      {download && standalone && <Button asChild size="sm"><a href={download} download>Descargar MP4</a></Button>}
    </div>
    {audio && job.nombre === "preview" && <audio aria-label="Escuchar muestra de voz" controls preload="metadata" src={audio} className="w-full" />}
  </section>;
}

export function JobDetail({ job }: { job: StudioJob }) {
  return <div className="flex flex-col gap-5">
    <Button asChild variant="ghost" size="sm" className="self-start"><Link href="/trabajos"><ArrowLeft data-icon="inline-start" />Trabajos</Link></Button>
    <header><h1 className="text-3xl font-extrabold tracking-[-.055em]">{workTitle(job)}</h1><p className="mt-2 text-sm text-muted-foreground">Iniciado el {displayDate(job.inicio * 1000)}</p></header>
    <JobMonitor id={job.id} initial={job} standalone />
    {job.proyecto && <Button asChild variant="outline" className="self-start"><Link href={`/proyecto/${idPath(job.proyecto)}`}>Volver al proyecto</Link></Button>}
    {job.requiere_revision && <Alert>El worker no pudo confirmar el resultado de una llamada al proveedor. Revisá el consumo del proyecto antes de repetirla.</Alert>}
  </div>;
}

export function JobEmpty() { return <Empty icon={<Activity />} title="No hay trabajos" hint="Los trabajos de generación y sus resultados aparecen acá." />; }
