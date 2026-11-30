"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { apiMessage, idPath, jsonMap, mutateApi } from "./api";
import { EditorPanel, SaveButton, formText } from "./editor-fields";
import { NewProject } from "./new-project";

const rhythms = [["muy_lento", "Muy lento"], ["lento", "Lento"], ["medio", "Medio"], ["rapido", "Rápido"], ["muy_rapido", "Muy rápido"]];

export function StyleSettings({ initial }: { initial: { id: string; name: string; note: string; language: string; guidance: string; rhythm: string } }) {
  const [name, setName] = useState(initial.name);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  async function update(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const ritmo = formText(form, "ritmo");
    const idioma = formText(form, "idioma").trim();
    const nombre = formText(form, "nombre").trim();
    setSaving(true);
    setSaved(false);
    setError("");
    try {
      await mutateApi("PUT", `/api/presets-light/${idPath(initial.id)}`, jsonMap, {
        nombre, nota: formText(form, "nota"), instrucciones: formText(form, "indicaciones"),
        ...(idioma && { idioma }), ...(ritmo && { ritmo }),
      });
      setName(nombre);
      setSaved(true);
    } catch (failure) { setError(apiMessage(failure)); }
    finally { setSaving(false); }
  }

  return <div className="grid gap-5">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <h1 className="min-w-0 break-words text-3xl font-extrabold tracking-[-.055em]">{name}</h1>
      <NewProject style={{ id: initial.id, name }} trigger={<Button type="button">Crear video con este estilo</Button>} />
    </header>
    <EditorPanel title="Ajustes del estilo">
      <form className="grid gap-4" onSubmit={(event) => void update(event)}>
        <Field><FieldLabel htmlFor="style-name">Nombre del estilo</FieldLabel><Input id="style-name" name="nombre" maxLength={120} defaultValue={initial.name} required /></Field>
        <Field><FieldLabel htmlFor="style-note">Nota</FieldLabel><Textarea id="style-note" name="nota" maxLength={2000} defaultValue={initial.note} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field><FieldLabel htmlFor="style-language">Idioma (código)</FieldLabel><Input id="style-language" name="idioma" pattern="[a-z]{2,3}(-[A-Za-z0-9]{2,8})*" defaultValue={initial.language} /></Field>
          <Field><FieldLabel htmlFor="style-rhythm">Ritmo</FieldLabel><NativeSelect id="style-rhythm" name="ritmo" defaultValue={initial.rhythm}>
            <option value="">Usar ritmo del estilo</option>{rhythms.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </NativeSelect></Field>
        </div>
        <Field><FieldLabel htmlFor="style-guidance">Indicaciones del guion</FieldLabel><Textarea id="style-guidance" name="indicaciones" maxLength={20000} defaultValue={initial.guidance} /></Field>
        {error && <Alert>{error}</Alert>}
        {saved && <Alert tone="success">Estilo actualizado.</Alert>}
        <div><SaveButton busy={saving}>Guardar estilo</SaveButton></div>
      </form>
    </EditorPanel>
  </div>;
}
