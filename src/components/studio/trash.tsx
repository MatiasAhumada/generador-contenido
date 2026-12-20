"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArchiveRestore, Trash2 } from "lucide-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Alert, Empty, Spinner } from "@/components/ui/feedback";
import { apiMessage, displayDate, idPath, mutateApi, type StudioProject } from "./api";

const restoreSchema = z.object({ restaurado: z.string() });

export function TrashList({ initial }: { initial: (StudioProject & { carpeta: string; apartado: string })[] }) {
  const router = useRouter();
  const [refreshing, startTransition] = useTransition();
  const [busy, setBusy] = useState("");
  const [restored, setRestored] = useState<z.output<typeof restoreSchema>>();
  const [error, setError] = useState("");

  async function restore(id: string) {
    if (busy || refreshing) return;
    setBusy(id);
    setError("");
    setRestored(undefined);
    try {
      const result = await mutateApi("POST", `/api/proyectos/papelera/${idPath(id)}/restaurar`, restoreSchema);
      setRestored(result);
      startTransition(() => router.refresh());
    } catch (failure) { setError(apiMessage(failure)); }
    finally { setBusy(""); }
  }

  return <div className="grid min-w-0 gap-8" aria-busy={Boolean(busy) || refreshing}>
    <header><h1 className="text-[32px] font-semibold tracking-[-.02em] sm:text-[40px]">Papelera</h1><p className="mt-3 text-sm leading-relaxed text-muted-foreground">Tus proyectos apartados. Restauralos para volver a trabajar en ellos.</p></header>
    {error && <Alert>{error}</Alert>}
    {restored && <Alert tone="success">Proyecto restaurado. <Link className="font-bold underline" href={`/proyecto/${idPath(restored.restaurado)}`}>Abrir proyecto</Link></Alert>}
    {initial.length ? <ul className="surface min-w-0 divide-y">
      {initial.map((project) => <li key={project.carpeta} className="flex min-w-0 flex-col items-start justify-between gap-4 p-6 sm:flex-row sm:items-center">
        <div className="min-w-0"><h2 className="break-words text-base font-semibold [overflow-wrap:anywhere]">{project.nombre}</h2><p className="mt-2 text-xs text-muted-foreground">Enviado a papelera el {displayDate(project.apartado)}</p></div>
        <Button type="button" variant="outline" className="min-h-11" aria-label={`Restaurar ${project.nombre}`} disabled={Boolean(busy) || refreshing} onClick={() => void restore(project.carpeta)}>
          {busy === project.carpeta ? <><Spinner />Restaurando…</> : <><ArchiveRestore data-icon="inline-start" />Restaurar</>}
        </Button>
      </li>)}
    </ul> : <Empty icon={<Trash2 />} title="La papelera está vacía" hint="Los proyectos que apartes de tu biblioteca van a aparecer acá."><Button asChild variant="outline"><Link href="/studio">Volver a proyectos</Link></Button></Empty>}
  </div>;
}
