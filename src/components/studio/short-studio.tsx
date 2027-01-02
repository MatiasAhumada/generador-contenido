"use client";

import { useState } from "react";
import { ShortRehearsal } from "./short-rehearsal";
import Link from "next/link";
import { partialShortLabel } from "@/lib/short-production-status";
import { ArrowUpRight, Clapperboard, Layers3, Play, Sparkles } from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Alert, Spinner } from "@/components/ui/feedback";
import { GenericModal } from "@/components/ui/generic-modal";
import { useShortStudio } from "@/hooks/use-short-studio";
import { useShortSetup } from "@/hooks/use-short-setup";
import { isActive } from "@/hooks/use-job";
import type { ShortSummary } from "@/interfaces/short.interface";
import { shortPlanSchema } from "@/schemas/short.schema";
import { motionPlan } from "@/schemas/motion.schema";
import { JobMonitor, JobStatus } from "./job-monitor";
import { ShortComposer } from "./short-composer";
import { ShortConnections } from "./short-connections";
import { ShortDocuments } from "./short-documents";
import { HybridReport } from "./hybrid-report";
import { ShortHistory } from "./short-history";
import { MotionEditor } from "./motion-editor";
import { ShortGallery } from "./short-gallery";
import { ShortDetailState } from "./short-detail-state";
import { VideoCost } from "./video-cost";
import { VideoDelivery } from "./video-delivery";
import { StoryPreview } from "./story-preview";
import { EditorialFrame } from "./editorial-frame";
import { VoiceComparison } from "./voice-comparison";
import { localMedia } from "./api";

export function ShortStudio({ initial, selectedId, simulated, nextPage }: { initial: ShortSummary[]; selectedId?: string; simulated: boolean; nextPage: number | null }) {
  const studio = useShortStudio(initial, selectedId, nextPage);
  const connections = useShortSetup();
  const reduced = useReducedMotion();
  const [preview, setPreview] = useState(Boolean(selectedId));
  const [deletedNotice,setDeletedNotice]=useState("");
  const [origin, setOrigin] = useState("last-preview");
  const script = studio.detail?.pasos.find(step => step.id === "guion")?.salidas;
  const plan = shortPlanSchema.safeParse(script?.short_plan).data;
  const assets = studio.detail?.pasos.find((step) => step.id === "assets");
  const movementPlan = motionPlan.safeParse(studio.detail?.pasos.find((step) => step.id === "callouts")?.params.plan_movimiento ?? assets?.params.plan_movimiento ?? studio.detail?.pasos.find((step) => step.id === "guion")?.salidas.plan_movimiento);
  const needsMotion = assets?.params.modo_visual === "capas" && !movementPlan.success;
  const narration = localMedia.safeParse(studio.detail?.pasos.find((step) => step.id === "voz")?.salidas.pista).data;
  const working = isActive(studio.selected?.trabajo ?? undefined);
  const ready = connections.ready;
  function show(id: string, focusId = `short-${id}`) { studio.select(id); setOrigin(focusId); setPreview(true); }
  function close(next: boolean) {
    setPreview(next);
    if (!next) { const address = new URL(window.location.href); address.searchParams.delete("proyecto"); window.history.replaceState(null, "", address); }
  }
  return <div className="short-landing">
    <motion.header initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }} className="short-intro relative isolate">
      <div className="relative z-10"><div className="mb-3 flex items-center gap-3"><span className="intro-eyebrow"><span className="size-1.5 rounded-full bg-primary" />TU ESTUDIO CREATIVO</span><span className="text-[10px] font-medium tracking-wide text-muted-foreground">YOUTUBE SHORTS + TIKTOK</span></div><h1 className="font-heading text-[34px] font-semibold leading-[1.12] tracking-[-.055em] sm:text-[46px] lg:text-[52px]">Tu idea. <span className="intro-accent">En movimiento.</span></h1><p className="mt-3 max-w-lg text-sm leading-relaxed text-muted-foreground">Una idea, tu estilo y una historia que cobra vida.</p></div>
      <div aria-hidden="true" className="story-reel pointer-events-none absolute right-8 top-3 hidden h-44 w-48 lg:block"><motion.div animate={reduced ? { y: 0 } : { y: [0, -8, 0] }} transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }} className="reel-frame reel-frame-back"><Layers3 className="size-5" /><span>ESCENAS</span></motion.div><motion.div animate={reduced ? { y: 0 } : { y: [0, 8, 0] }} transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }} className="reel-frame reel-frame-front"><span className="reel-orbit" /><span className="reel-play"><Play className="size-5 fill-current" /></span><span>9:16</span></motion.div><span className="reel-caption"><Sparkles className="size-3" />DE IDEA A HISTORIA</span></div>
    </motion.header>
    <div className="creation-space"><ShortComposer busy={studio.busy} create={studio.create} loading={connections.loading} choice={connections.choice} ready={ready} /><details open={!ready && !connections.loading}><summary className="min-h-11 cursor-pointer py-3 text-sm font-medium">Configuración y conexiones</summary><ShortConnections setup={connections.setup} loading={connections.loading} busy={connections.busy} error={connections.error} act={connections.act} refresh={connections.refresh} /><VoiceComparison simulated={simulated} /></details></div>
    {studio.progress && <p role="status">{studio.progress}</p>}
    {studio.error && <Alert>{studio.error}<Button variant="ghost" size="sm" onClick={studio.refresh}>Actualizar</Button></Alert>}
    {studio.selected?.trabajo && <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="recent-production flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border p-4 sm:px-5"><div className="flex min-w-0 items-center gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent text-accent-foreground">{working ? <Spinner /> : <Clapperboard className="size-4" />}</span><div className="min-w-0"><p className="text-[10px] font-medium uppercase tracking-widest text-muted-foreground">{working ? "Tu idea está tomando forma" : "Tu última creación"}</p><p className="mt-1 max-w-lg truncate text-sm font-semibold">{studio.selected.nombre}</p></div></div><div className="flex items-center gap-3">{partialShortLabel(studio.selected) ? <span className="text-xs">{partialShortLabel(studio.selected)}</span> : <JobStatus job={studio.selected.trabajo} />}<Button id="last-preview" variant="ghost" size="sm" className="text-accent-foreground" onClick={() => { if (studio.selected) show(studio.selected.id, "last-preview"); }}>{working ? "Ver progreso" : studio.selected.trabajo.estado_interno === "failed" ? "Revisar fallo" : "Ver detalle"}<ArrowUpRight /></Button></div></motion.div>}
    {deletedNotice&&<Alert tone="success">{deletedNotice} <Link href="/papelera" className="underline">Abrir Papelera</Link></Alert>}<ShortGallery shorts={studio.shorts} select={show} refresh={studio.refresh} onDeleted={id=>{setDeletedNotice(`Short enviado a Papelera: ${studio.shorts.find(s=>s.id===id)?.nombre ?? id}.`);if(studio.selected?.id===id)setPreview(false);studio.remove(id);}} />
    {studio.nextPage != null && <div className="flex justify-center"><Button variant="outline" disabled={studio.morePending} onClick={() => void studio.more()}>{studio.morePending && <Spinner />}Ver más videos</Button></div>}
    <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-6 text-[11px] text-muted-foreground"><span>Hecho para dar vida a tus ideas.</span><div className="flex flex-wrap items-center gap-4">{simulated && <span>Proveedores simulados</span>}<Link href="/studio" className="inline-flex min-h-11 items-center transition-colors hover:text-accent-foreground">Archivo de proyectos<ArrowUpRight className="ml-1 inline size-3" /></Link></div></footer>
    <GenericModal open={preview} onOpenChange={close} returnFocusId={origin} title={studio.selected?.nombre ?? "Tu short"} description="Tu video, su guion y las fuentes, en el mismo lugar." className="max-w-4xl">
      <ShortDetailState loading={studio.loading} error={studio.detailError} hasDetail={Boolean(studio.detail)} job={studio.selected?.trabajo} retry={studio.reloadDetail}>{studio.progress && <p role="status">{studio.progress}</p>}{studio.detail && <div className="grid min-w-0 items-start gap-6 md:grid-cols-2"><div className={studio.detail.proyecto.config?.short_rehearsal ? "flex min-w-0 flex-col gap-4 md:col-span-2" : "flex min-w-0 flex-col gap-4"}>{studio.detail.proyecto.config?.short_rehearsal && studio.selected ? <ShortRehearsal key={studio.selected.id} project={studio.selected.id} /> : <>{studio.selected?.trabajo && working && <JobMonitor key={studio.selected.trabajo.id} id={studio.selected.trabajo.id} initial={studio.selected.trabajo} onTerminal={studio.refresh} />}{studio.selected && assets?.params.modo_visual !== "automatico" && <MotionEditor key={studio.selected.id} endpoint={`/api/proyectos/${encodeURIComponent(studio.selected.id)}`} params={{ plan_movimiento: studio.detail.pasos.find((step) => step.id === "assets")?.salidas.plan_movimiento ?? studio.detail.pasos.find((step) => step.id === "guion")?.salidas.plan_movimiento, ...studio.detail.pasos.find((step) => step.id === "assets")?.params, ...studio.detail.pasos.find((step) => step.id === "callouts")?.params }} count={studio.selected.duracion / 5} busy={studio.busy || working} refresh={studio.refresh} />}{studio.selected && studio.detail.proyecto.config?.historias_animadas === true && (studio.detail.proyecto.config?.editorial_fotograma_v1 === true ? !working && !studio.progress && <details open={!studio.detail.video.vista} className="min-w-0">
              <summary className="min-h-11 cursor-pointer py-3 font-medium">Revisar o corregir escenas</summary>
              <EditorialFrame key={studio.selected.id} project={studio.selected.id} busy={studio.busy || working} refresh={studio.refresh} />
            </details> : <StoryPreview key={studio.selected.id} project={studio.selected.id} ready={Boolean(assets?.salidas.escenas)} busy={studio.busy || working} />)}{needsMotion && <Alert tone="info">Revisá el plan en Escenas animadas antes de continuar. Guardarlo no inicia proveedores.</Alert>}<VideoDelivery key={`${studio.selected?.id}-${studio.detail.video.vista ?? ""}`} video={studio.detail.video} stale={false} mountAction={!Boolean(studio.detail.proyecto.config?.editorial_fotograma_v1) && <Button disabled={studio.busy || working || !ready || needsMotion} onClick={() => void studio.retry()}><Clapperboard />{working ? "Generación en curso" : "Continuar generación"}</Button>} />{studio.selected && assets?.params.modo_visual === "hibrido" && <HybridReport project={studio.selected.id} busy={studio.busy || working} refresh={studio.refresh} revision={`${studio.selected.trabajo?.estado_interno}-${studio.selected.trabajo?.progreso}`} />}{studio.selected && <ShortHistory project={studio.selected.id} />}{!working && studio.selected && (studio.detail.video.vista || studio.detail.video.vence || studio.detail.video.estado === "vencido") && <VideoCost key={`${studio.selected.id}-${studio.selected.trabajo?.id}`} projectId={studio.selected.id} simulated={simulated} />}</>}</div>{!studio.detail.proyecto.config?.short_rehearsal && <div className="min-w-0">{plan && <ShortDocuments review={script?.revision} plan={plan} narration={narration} />}{studio.selected && <Link href={`/proyecto/${studio.selected.id}`} className="mt-6 inline-flex min-h-11 items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground">Editar y regenerar este short<ArrowUpRight className="size-3" /></Link>}</div>}</div>}
      </ShortDetailState>
    </GenericModal>
  </div>;
}
