"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Plus } from "lucide-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Alert, Spinner } from "@/components/ui/feedback";
import { Input, Textarea } from "@/components/ui/input";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { projectNameSchema, projectSlug } from "@/server/domain/project-input";
import { PROJECT_FORM_LIMITS } from "@/constants/project.constant";
import { apiMessage, idPath, mutateApi } from "./api";

const createdProject = z.object({ proyecto: z.object({ id: z.string() }) });
const projectFields = z.object({
  nombre: z.string().trim().min(1, "Escribí un nombre para el proyecto.").pipe(projectNameSchema).refine((name) => Boolean(projectSlug(name)), "Usá al menos una letra o un número en el nombre."),
  material: z.string().max(PROJECT_FORM_LIMITS.material, "El material supera el límite permitido."),
  duracion_objetivo_s: z.number().int("Ingresá una duración en segundos enteros.").min(PROJECT_FORM_LIMITS.minDuration, "La duración mínima es de 10 segundos.").max(PROJECT_FORM_LIMITS.maxDuration, "La duración máxima es de 7200 segundos."),
  formato: z.enum(["vertical", "horizontal"]),
});
interface ProjectFieldErrors { nombre?: string; material?: string; duracion_objetivo_s?: string; formato?: string }

export function NewProject({ trigger, style }: { trigger?: ReactNode; style?: { id: string; name: string } }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<ProjectFieldErrors>({});
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => { formRef.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus(); }, [fieldErrors]);

  async function create(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    setError("");
    const parsed = projectFields.safeParse({ nombre: form.get("name"), material: form.get("material"), duracion_objetivo_s: Number(form.get("duration")), formato: form.get("format") });
    if (!parsed.success) {
      const errors = z.flattenError(parsed.error).fieldErrors;
      setFieldErrors({ nombre: errors.nombre?.[0], material: errors.material?.[0], duracion_objetivo_s: errors.duracion_objetivo_s?.[0], formato: errors.formato?.[0] });
      return;
    }
    setFieldErrors({});
    setBusy(true);
    try {
      const url = style ? `/api/presets-light/${idPath(style.id)}/video` : "/api/proyectos";
      const result = await mutateApi("POST", url, createdProject, parsed.data);
      setOpen(false);
      router.push(`/proyecto/${idPath(result.proyecto.id)}`);
      router.refresh();
    } catch (failure) { setError(apiMessage(failure)); }
    finally { setBusy(false); }
  }

  return <Dialog open={open} onOpenChange={(value) => {
    if (busy) return;
    setOpen(value);
    if (value) { setError(""); setFieldErrors({}); }
  }}>
    <DialogTrigger asChild>{trigger ?? <Button type="button" size="lg"><Plus data-icon="inline-start" />Nuevo proyecto</Button>}</DialogTrigger>
    <DialogContent closeDisabled={busy}>
      <div><DialogTitle>Nuevo proyecto</DialogTitle><DialogDescription>{style ? `Usá el estilo ${style.name} como punto de partida.` : "Empezá por la idea. Podés completar los detalles en el editor."}</DialogDescription></div>
      <form ref={formRef} noValidate aria-busy={busy} onSubmit={(event) => void create(event)} onChange={() => { setFieldErrors({}); setError(""); }} className="flex flex-col gap-6">
        <FieldGroup className="gap-6">
          <Field data-invalid={Boolean(fieldErrors.nombre)}><FieldLabel htmlFor="project-name">Nombre</FieldLabel><Input id="project-name" name="name" required maxLength={PROJECT_FORM_LIMITS.name} placeholder="Ej. Un taller en el barrio" disabled={busy} aria-invalid={Boolean(fieldErrors.nombre)} aria-describedby="project-name-error" /><FieldError id="project-name-error">{fieldErrors.nombre}</FieldError></Field>
          <Field data-invalid={Boolean(fieldErrors.material)}><FieldLabel htmlFor="project-source">Material de origen</FieldLabel><Textarea id="project-source" name="material" placeholder="Una idea, tus notas o un guion…" rows={4} maxLength={PROJECT_FORM_LIMITS.material} disabled={busy} aria-invalid={Boolean(fieldErrors.material)} aria-describedby="project-source-hint project-source-error" /><FieldDescription id="project-source-hint">Opcional. Podés cargarlo más adelante.</FieldDescription><FieldError id="project-source-error">{fieldErrors.material}</FieldError></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field data-invalid={Boolean(fieldErrors.duracion_objetivo_s)}><FieldLabel htmlFor="project-duration">Duración (segundos)</FieldLabel><Input id="project-duration" name="duration" type="number" min={PROJECT_FORM_LIMITS.minDuration} max={PROJECT_FORM_LIMITS.maxDuration} step={1} defaultValue={30} required disabled={busy} aria-invalid={Boolean(fieldErrors.duracion_objetivo_s)} aria-describedby="project-duration-error" /><FieldError id="project-duration-error">{fieldErrors.duracion_objetivo_s}</FieldError></Field>
            <Field data-invalid={Boolean(fieldErrors.formato)}><FieldLabel htmlFor="project-format">Formato</FieldLabel><Select name="format" defaultValue="vertical" disabled={busy}><SelectTrigger id="project-format" aria-invalid={Boolean(fieldErrors.formato)} aria-describedby="project-format-error"><SelectValue /></SelectTrigger><SelectContent><SelectGroup><SelectItem value="vertical">Vertical 9:16</SelectItem><SelectItem value="horizontal">Horizontal 16:9</SelectItem></SelectGroup></SelectContent></Select><FieldError id="project-format-error">{fieldErrors.formato}</FieldError></Field>
          </div>
        </FieldGroup>
        {error && <Alert>{error}</Alert>}
        <div className="flex flex-wrap justify-end gap-3 border-t border-border pt-6">
          <DialogClose asChild><Button type="button" variant="outline" disabled={busy}>Cancelar</Button></DialogClose>
          <Button type="submit" disabled={busy}>{busy ? <><Spinner /><span role="status">Creando proyecto…</span></> : <>Crear proyecto<ArrowRight data-icon="inline-end" /></>}</Button>
        </div>
      </form>
    </DialogContent>
  </Dialog>;
}
