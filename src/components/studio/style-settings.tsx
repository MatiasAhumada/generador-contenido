"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { STYLE_LIMITS, STYLE_RHYTHM_OPTIONS } from "@/constants/settings.constant";
import { useEditorValidation } from "@/hooks/use-editor-validation";
import type { StyleFields } from "@/interfaces/settings.interface";
import { styleFieldsSchema, styleSavedSchema } from "@/schemas/settings.schema";
import { apiMessage, idPath, mutateApi } from "./api";
import { EditorPanel, SaveButton, formText } from "./editor-fields";
import { EditorSelect } from "./editor-controls";
import { NewProject } from "./new-project";
import { StudioPageHeader } from "./page-header";

export function StyleSettings({ initial, children }: { initial: StyleFields; children?: ReactNode }) {
  const router = useRouter();
  const [name, setName] = useState(initial.name);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const validation = useEditorValidation();

  async function update(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const form = new FormData(event.currentTarget);
    const fields = validation.validate(styleFieldsSchema, { nombre: formText(form, "nombre"), nota: formText(form, "nota"), idioma: formText(form, "idioma"), ritmo: formText(form, "ritmo"), instrucciones: formText(form, "indicaciones") }, event.currentTarget);
    if (!fields) return;
    setSaving(true); setSaved(false); setError("");
    try {
      const result = await mutateApi("PUT", `/api/presets-light/${idPath(initial.id)}`, styleSavedSchema, {
        nombre: fields.nombre, nota: fields.nota, instrucciones: fields.instrucciones,
        ...(fields.idioma && { idioma: fields.idioma }), ...(fields.ritmo !== "inherit" && { ritmo: fields.ritmo }),
      });
      setName(result.preset.nombre); setSaved(true); router.refresh();
    } catch (failure) { setError(apiMessage(failure)); }
    finally { setSaving(false); }
  }

  return <div className="flex min-w-0 flex-col gap-8">
    <StudioPageHeader title={name} eyebrow="ESTILO DE CANAL" description="Guardá una dirección compartida para tus próximas historias." actions={<NewProject style={{ id: initial.id, name }} trigger={<Button type="button" disabled={saving}>Crear video con este estilo</Button>} />} />
    <div className="editor-section-grid">
      <EditorPanel title="Ajustes del estilo" description="Los cambios se aplican a los próximos proyectos que crees con este estilo.">
        <form noValidate aria-busy={saving} onSubmit={(event) => void update(event)} onChange={() => { validation.clear(); setError(""); setSaved(false); }}><FieldGroup className="gap-6">
          <Field data-invalid={Boolean(validation.errors.nombre)}><FieldLabel htmlFor="style-name">Nombre del estilo</FieldLabel><Input id="style-name" name="nombre" maxLength={STYLE_LIMITS.name} defaultValue={initial.name} disabled={saving} required aria-invalid={Boolean(validation.errors.nombre)} aria-describedby="style-name-error" /><FieldError id="style-name-error">{validation.errors.nombre}</FieldError></Field>
          <Field><FieldLabel htmlFor="style-note">Nota</FieldLabel><Textarea id="style-note" name="nota" maxLength={STYLE_LIMITS.note} defaultValue={initial.note} disabled={saving} /></Field>
          <Field data-invalid={Boolean(validation.errors.idioma)}><FieldLabel htmlFor="style-language">Idioma (código)</FieldLabel><Input id="style-language" name="idioma" defaultValue={initial.language} disabled={saving} aria-invalid={Boolean(validation.errors.idioma)} aria-describedby="style-language-hint style-language-error" /><FieldDescription id="style-language-hint">Si lo dejás vacío, se conserva el idioma actual.</FieldDescription><FieldError id="style-language-error">{validation.errors.idioma}</FieldError></Field>
          <Field><FieldLabel htmlFor="style-rhythm">Ritmo</FieldLabel><EditorSelect id="style-rhythm" name="ritmo" defaultValue={initial.rhythm || "inherit"} options={STYLE_RHYTHM_OPTIONS} disabled={saving} /></Field>
          <Field><FieldLabel htmlFor="style-guidance">Indicaciones del guion</FieldLabel><Textarea id="style-guidance" name="indicaciones" rows={6} maxLength={STYLE_LIMITS.guidance} defaultValue={initial.guidance} disabled={saving} /></Field>
          {error && <Alert>{error}</Alert>}{saved && <Alert tone="success">Estilo actualizado.</Alert>}
          <div><SaveButton busy={saving}>Guardar estilo</SaveButton></div>
        </FieldGroup></form>
      </EditorPanel>
      <div className="flex min-w-0 flex-col gap-6">{children}</div>
    </div>
  </div>;
}
