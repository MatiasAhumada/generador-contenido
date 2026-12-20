"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Clapperboard, Download, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, Badge, Empty, Spinner } from "@/components/ui/feedback";
import { JOB_UI_TIMING } from "@/constants/job-ui.constant";
import { displayDate, displayTime, type StudioDetail } from "./api";
import { EditorPanel } from "./editor-fields";

export function VideoDelivery({ video, stale, mountAction }: { video: StudioDetail["video"]; stale: boolean; mountAction: ReactNode }) {
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const [expired, setExpired] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const observeVideo = useCallback((element: HTMLVideoElement | null) => {
    if (!element) return;
    if (element.error) setFailed(true);
    else if (element.readyState >= 2) setReady(true);
  }, []);
  useEffect(() => {
    if (!video.vence) return;
    const deadline = Date.parse(video.vence);
    if (!Number.isFinite(deadline)) return;
    let timer: number;
    function check() {
      const remaining = deadline - Date.now();
      if (remaining <= 0) setExpired(true);
      else timer = window.setTimeout(check, Math.min(remaining + 50, JOB_UI_TIMING.exportCheckMs));
    }
    check();
    return () => window.clearTimeout(timer);
  }, [video.vence]);
  const unavailable = expired || video.estado === "vencido";
  return <EditorPanel title="Video final" description="Revisá el montaje y guardá una copia mientras la exportación esté disponible.">
    {unavailable ? <Empty icon={<Clapperboard />} title="La exportación venció" hint="Volvé a montar el video para preparar una nueva descarga temporal.">{mountAction}</Empty> : failed ? <div className="flex flex-col gap-4"><Empty icon={<Clapperboard />} title="El video no se pudo cargar" hint="Reintentá la vista previa. Si el archivo ya no está disponible, prepará un nuevo montaje."><div className="flex flex-wrap justify-center gap-3"><Button variant="outline" onClick={() => { setFailed(false); setReady(false); setAttempt((previous) => previous + 1); }}><RotateCcw data-icon="inline-start" />Reintentar vista previa</Button>{mountAction}</div></Empty></div> : video.vista ? <div className="flex flex-col gap-4">
      {stale && <Alert tone="info">Esta exportación corresponde a una versión anterior del proyecto.</Alert>}
      <video key={attempt} ref={observeVideo} controls playsInline preload="metadata" className="max-h-120 w-full rounded-lg bg-black" src={video.vista} onLoadedData={() => setReady(true)} onCanPlay={() => setReady(true)} onError={() => setFailed(true)} aria-label="Previsualización del video final" />
      {!ready && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Spinner />Cargando vista previa…</p>}
      <div className="flex flex-wrap items-center justify-between gap-3"><Badge>{video.estado === "anterior" ? "Archivo anterior" : "Disponible"}</Badge>{video.descarga && <Button asChild><a href={video.descarga} download><Download data-icon="inline-start" />Descargar MP4</a></Button>}</div>
      {video.vence && <p className="text-sm text-muted-foreground">Descarga temporal hasta el <time dateTime={video.vence}>{displayDate(video.vence)} a las {displayTime(video.vence)}</time>. Si vence, podés volver a montar el video.</p>}
    </div> : <Empty icon={<Clapperboard />} title="El video está pendiente" hint="Prepará el montaje para previsualizar y descargar el MP4.">{mountAction}</Empty>}
  </EditorPanel>;
}
