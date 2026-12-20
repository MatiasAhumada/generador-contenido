"use client";

import { useState } from "react";
import { Play } from "lucide-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Alert, Spinner } from "@/components/ui/feedback";
import { apiMessage, localMedia, mutateApi } from "./api";

const previewResult = z.object({ url: localMedia, duracion: z.number(), proveedores: z.literal(false) });

export function StoryPreview({ project, ready, busy }: { project: string; ready: boolean; busy: boolean }) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  async function prepare() {
    if (loading || busy) return;
    setLoading(true); setError("");
    try {
      const response = await mutateApi("POST", `/api/proyectos/${encodeURIComponent(project)}/animacion/prueba`, previewResult, { escena: "inicio" });
      setUrl(response.url);
    } catch (failure) { setError(apiMessage(failure)); }
    finally { setLoading(false); }
  }
  return <section aria-label="Vista previa de la historia" className="rounded-2xl border border-border bg-card p-4">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-semibold">Primeros 10 segundos</h3><p className="mt-1 text-xs text-muted-foreground">Dos planos animados de esta tarjeta, sin llamar a proveedores. La prueba visual no incluye voz ni subtítulos.</p></div><Button variant="outline" disabled={!ready || busy || loading} onClick={() => void prepare()}>{loading ? <Spinner /> : <Play className="size-4" />}{loading ? "Preparando planos…" : url ? "Actualizar vista previa" : "Previsualizar"}</Button></div>
    {error && <Alert>{error}</Alert>}
    {url && <video aria-label="Vista previa de dos planos animados" className="mx-auto mt-4 max-h-[55vh] w-auto max-w-full rounded-xl bg-black" src={url} controls playsInline preload="metadata" onError={() => setError("No se pudo abrir la vista previa. Volvé a prepararla.")} />}
  </section>;
}
