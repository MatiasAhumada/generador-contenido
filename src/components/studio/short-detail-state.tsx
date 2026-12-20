"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Alert, Spinner } from "@/components/ui/feedback";
import { JOB_STEP_LABELS, JOB_PROJECT_TABS } from "@/constants/job-ui.constant";
import { idPath, type StudioJob } from "./api";

export function ShortDetailState({ loading, error, hasDetail, job, retry, children }: {
  loading: boolean; error: string; hasDetail: boolean; job?: StudioJob | null; retry: () => void; children: ReactNode;
}) {
  const stopped = job && ["failed", "review", "canceled"].includes(job.estado_interno);
  const tab = JOB_PROJECT_TABS[job?.paso ?? ""] ?? "guion";
  return <div className="flex min-w-0 flex-col gap-5">
    {stopped && <section aria-label="Estado de la generación" className="flex flex-col gap-3 rounded-xl border border-destructive/30 bg-danger-surface p-4"><h3 className="font-semibold">El short se detuvo en {JOB_STEP_LABELS[job.paso ?? ""] ?? "la generación"}</h3><p role="status" className="text-sm leading-relaxed">{job.mensaje}</p><p className="text-xs text-muted-foreground">Volver a cargar este detalle no inicia otra generación. Para revisar o repetir la etapa detenida, abrí la edición avanzada.</p><div className="flex flex-wrap gap-2"><Button asChild variant="outline" size="sm"><Link href={`/proyecto/${idPath(job.proyecto)}?tab=${tab}`}>Revisar {JOB_STEP_LABELS[job.paso ?? ""] ?? "etapa"}</Link></Button><Button asChild variant="ghost" size="sm"><Link href={`/trabajo/${idPath(job.id)}`}>Ver trabajo</Link></Button></div><p className="break-all text-[11px] text-muted-foreground">Referencia del trabajo: {job.id}</p></section>}
    {loading ? <p role="status" className="flex items-center gap-2 py-8 text-sm text-muted-foreground"><Spinner />Abriendo tu short…</p> : error || !hasDetail ? <section aria-label="Error al cargar el short" className="flex flex-col items-start gap-4"><h3 className="font-heading font-semibold">No se pudo abrir este short</h3><Alert>{error || "El detalle no está disponible. Volvé a consultar el proyecto."}</Alert><p className="text-xs text-muted-foreground">Reintentar la carga solo consulta los datos guardados.</p><Button variant="outline" onClick={retry}>Reintentar carga</Button></section> : children}
  </div>;
}
