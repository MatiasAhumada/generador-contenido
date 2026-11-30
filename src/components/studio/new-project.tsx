"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight, Plus } from "lucide-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Alert, Spinner } from "@/components/ui/feedback";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { apiMessage, idPath, mutateApi } from "./api";

const createdProject = z.object({ proyecto: z.object({ id: z.string() }) });

export function NewProject({ trigger, style }: { trigger?: ReactNode; style?: { id: string; name: string } }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payload = { nombre: form.get("name"), material: form.get("material"), duracion_objetivo_s: Number(form.get("duration")), formato: form.get("format") };
    setError("");
    setBusy(true);
    try {
      const url = style ? `/api/presets-light/${idPath(style.id)}/video` : "/api/proyectos";
      const data = await mutateApi("POST", url, createdProject, payload);
      setOpen(false);
      router.push(`/proyecto/${idPath(data.proyecto.id)}`);
      router.refresh();
    } catch (failure) { setError(apiMessage(failure)); }
    finally { setBusy(false); }
  }

  return <Dialog open={open} onOpenChange={(value) => { if (!busy) { setOpen(value); if (value) setError(""); } }}>
    <DialogTrigger asChild>{trigger ?? <Button type="button" size="lg"><Plus data-icon="inline-start" />Nuevo proyecto</Button>}</DialogTrigger>
    <DialogContent>
      <div><DialogTitle>Nuevo proyecto</DialogTitle><DialogDescription>{style ? `Usá el estilo ${style.name} como punto de partida.` : "Definí qué querés contar y en qué formato."}</DialogDescription></div>
      <form onSubmit={(event) => void create(event)} className="flex flex-col gap-5">
        <FieldGroup>
          <Field><FieldLabel htmlFor="project-name">Nombre</FieldLabel><Input id="project-name" name="name" required maxLength={120} placeholder="Ej. Un taller en el barrio" disabled={busy} /></Field>
          <Field><FieldLabel htmlFor="project-source">Material de origen</FieldLabel><Textarea id="project-source" name="material" placeholder="Escribí o pegá la idea, las notas o el guion…" rows={4} maxLength={400000} disabled={busy} /><FieldDescription>Podés completarlo más adelante en el editor.</FieldDescription></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field><FieldLabel htmlFor="project-duration">Duración (segundos)</FieldLabel><Input id="project-duration" name="duration" type="number" min={10} max={7200} defaultValue={30} required disabled={busy} /></Field>
            <Field><FieldLabel htmlFor="project-format">Formato</FieldLabel><NativeSelect id="project-format" name="format" disabled={busy}><option value="vertical">Vertical 9:16</option><option value="horizontal">Horizontal 16:9</option></NativeSelect></Field>
          </div>
        </FieldGroup>
        {error && <Alert>{error}</Alert>}
        <div className="flex flex-wrap justify-end gap-2">
          <DialogClose asChild><Button type="button" variant="outline" disabled={busy}>Cancelar</Button></DialogClose>
          <Button type="submit" disabled={busy}>{busy ? <Spinner /> : null}Crear proyecto<ChevronRight data-icon="inline-end" /></Button>
        </div>
      </form>
    </DialogContent>
  </Dialog>;
}
