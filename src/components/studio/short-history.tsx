"use client";

import { useState } from "react";
import { z } from "zod";
import { History } from "lucide-react";
import { Field, FieldLabel } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { GenericModal } from "@/components/ui/generic-modal";
import { Alert, Spinner } from "@/components/ui/feedback";
import { apiMessage, detailSchema, readApi } from "./api";
import { EditorSelect } from "./editor-controls";

const historySchema = z.object({ versiones: z.array(z.object({ n: z.number(), activa: z.boolean(), fecha: z.string(), video: detailSchema.shape.video })) });
export function ShortHistory({ project }: { project: string }) {
  const [open, setOpen] = useState(false);
  const [versions, setVersions] = useState<z.output<typeof historySchema>["versiones"]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [pair, setPair] = useState(["", ""]);
  async function load() {
    setOpen(true); setLoading(true); setError("");
    try {
      const response = await readApi(`/api/proyectos/${encodeURIComponent(project)}/exportaciones`, historySchema);
      const sorted = response.versiones.toSorted((a, b) => b.n - a.n);
      setVersions(sorted); setPair([String(sorted[0]?.n ?? ""), String(sorted[1]?.n ?? sorted[0]?.n ?? "")]);
    } catch (failure) { setError(apiMessage(failure)); }
    finally { setLoading(false); }
  }
  return <><Button variant="ghost" onClick={() => void load()}><History />Versiones y comparar</Button><GenericModal open={open} onOpenChange={setOpen} title="Versiones de este short" description="El mismo proyecto, con sus montajes anteriores. Las descargas se conservan durante su plazo de retención." className="max-w-4xl">
    {loading && <p role="status" className="flex gap-2"><Spinner />Cargando versiones…</p>}{error && <Alert>{error}<Button variant="ghost" onClick={() => void load()}>Reintentar</Button></Alert>}
    {!loading && !error && !versions.length && <p>No hay montajes guardados todavía.</p>}
    {!loading && versions.length > 0 && <div className="grid min-w-0 gap-5 sm:grid-cols-2">{pair.map((value, side) => {
      const version = versions.find((entry) => String(entry.n) === value);
      return <div key={side} className="grid min-w-0 content-start gap-3"><Field><FieldLabel htmlFor={`history-${side}`}>Comparación {side + 1}</FieldLabel><EditorSelect id={`history-${side}`} value={value} onValueChange={(next) => setPair((current) => current.map((entry, index) => index === side ? next : entry))} options={versions.map((entry) => ({ value: String(entry.n), label: `Versión ${entry.n}${entry.activa ? " · actual" : ""}` }))} /></Field>{version?.video.vista ? <video key={version.video.vista} src={version.video.vista} controls playsInline preload="metadata" className="mx-auto max-h-[60vh] w-auto max-w-full rounded-xl border border-border" /> : <Alert tone="info">Esta exportación venció o ya no está disponible. Su historial se conserva; el MP4 anterior no se puede recuperar desde aquí.</Alert>}</div>;
    })}</div>}
  </GenericModal></>;
}
