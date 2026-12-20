"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Images, RotateCcw } from "lucide-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Alert, Badge, Empty, Spinner } from "@/components/ui/feedback";
import type { StyleMoodboardData } from "@/interfaces/settings.interface";
import { apiMessage, idPath, localMedia, readApi } from "./api";
import { EditorPanel } from "./editor-fields";
import { StyleArtwork } from "./style-artwork";

const boardEntry = z.object({ eje: z.string(), titulo: z.string(), url: localMedia });
const boardSchema = z.object({ referencias: z.number(), guia: z.string(), aprobado: z.array(boardEntry), propuesto: z.array(boardEntry) });

export function StyleMoodboard({ project, simulated }: { project?: string; simulated: boolean }) {
  const [board, setBoard] = useState<StyleMoodboardData>();
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!project) return;
    const controller = new AbortController();
    void readApi(`/api/proyectos/${idPath(project)}/moodboard`, boardSchema, controller.signal).then((result) => {
      if (!controller.signal.aborted) { setBoard(result); setError(""); }
    }).catch((failure) => { if (!controller.signal.aborted) setError(apiMessage(failure)); });
    return () => controller.abort();
  }, [project, revision]);

  return <EditorPanel title="Moodboard del estilo" description="El banco visual del taller asociado y sus propuestas pendientes de revisión.">
    {simulated && <Badge className="w-fit">IA simulada</Badge>}
    {error && <Alert>{error}</Alert>}
    {error && <Button type="button" variant="outline" onClick={() => { setError(""); setRevision((current) => current + 1); }}><RotateCcw data-icon="inline-start" />Reintentar moodboard</Button>}
    {project && !board && !error && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Spinner />Cargando moodboard…</p>}
    {board && <><p className="text-sm text-muted-foreground">{board.referencias} referencias del taller</p>{board.guia && <p className="break-words text-sm leading-relaxed [overflow-wrap:anywhere]">{board.guia}</p>}
      {[{ label: "Banco aprobado", entries: board.aprobado }, { label: "Propuestas por revisar", entries: board.propuesto }].map((group) => group.entries.length > 0 && <section key={group.label} className="flex flex-col gap-3"><h3 className="text-sm font-semibold">{group.label}</h3><div className="grid gap-4 sm:grid-cols-2">{group.entries.map((entry) => <figure key={entry.eje} className="min-w-0"><StyleArtwork src={entry.url} label={entry.titulo} /><figcaption className="mt-2 text-sm font-medium">{entry.titulo}</figcaption></figure>)}</div></section>)}
    </>}
    {(!project || board && !board.aprobado.length && !board.propuesto.length) && <Empty icon={<Images />} title="Moodboard pendiente" hint="Las láminas aprobadas y las propuestas aparecerán acá cuando estén disponibles." />}
    {project && <Button asChild variant="outline"><Link href={`/proyecto/${idPath(project)}?tab=imagenes`}>Abrir taller visual</Link></Button>}
  </EditorPanel>;
}
