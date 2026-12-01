"use client";

import { useState } from "react";
import Link from "next/link";
import { ArchiveRestore, Trash2 } from "lucide-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Alert, Empty, Spinner } from "@/components/ui/feedback";
import { apiMessage, displayDate, idPath, mutateApi, type StudioProject } from "./api";

const restoreSchema = z.object({ restaurado: z.string() });

export function TrashList({ initial }: { initial: (StudioProject & { carpeta: string; apartado: string })[] }) {
  const [projects, setProjects] = useState(initial);
  const [busy, setBusy] = useState("");
  const [restored, setRestored] = useState<z.output<typeof restoreSchema>>();
  const [error, setError] = useState("");

  async function restore(id: string) {
    setBusy(id);
    setError("");
    setRestored(undefined);
    try {
      const result = await mutateApi("POST", `/api/proyectos/papelera/${idPath(id)}/restaurar`, restoreSchema);
      setRestored(result);
      setProjects((current) => current.filter((item) => item.carpeta !== id));
    } catch (failure) { setError(apiMessage(failure)); }
    finally { setBusy(""); }
  }

  return <div className="grid gap-5">
    <header><h1 className="text-3xl font-extrabold tracking-[-.055em]">Papelera</h1><p className="mt-2 text-sm text-muted-foreground">Recuperá proyectos archivados.</p></header>
    {error && <Alert>{error}</Alert>}
    {restored && <Alert tone="success">Proyecto restaurado. <Link className="font-bold underline" href={`/proyecto/${idPath(restored.restaurado)}`}>Abrir proyecto</Link></Alert>}
    {projects.length ? <ul className="surface divide-y">
      {projects.map((project) => <li key={project.carpeta} className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-5">
        <div className="min-w-0"><h2 className="break-words font-bold">{project.nombre}</h2><p className="mt-1 text-xs text-muted-foreground">Archivado el {displayDate(project.apartado)}</p></div>
        <Button type="button" variant="outline" size="sm" aria-label={`Restaurar ${project.nombre}`} disabled={Boolean(busy)} onClick={() => void restore(project.carpeta)}>
          {busy === project.carpeta ? <Spinner /> : <ArchiveRestore data-icon="inline-start" />}Restaurar
        </Button>
      </li>)}
    </ul> : <Empty icon={<Trash2 />} title="La papelera está vacía" />}
  </div>;
}
