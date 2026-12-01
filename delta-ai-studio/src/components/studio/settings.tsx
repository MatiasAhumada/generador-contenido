"use client";

import { useState, type FormEvent } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Alert, Badge } from "@/components/ui/feedback";
import { Input, NativeSelect } from "@/components/ui/input";
import { apiMessage, jsonMap, mutateApi } from "./api";
import { EditorPanel, SaveButton, formText } from "./editor-fields";
import { ThemeToggle } from "./theme";

type Provider = "cartesia" | "openrouter" | "jamendo" | "freesound";
const providers: [Provider, string][] = [["cartesia", "Cartesia"], ["openrouter", "OpenRouter"],
  ["jamendo", "Jamendo"], ["freesound", "Freesound"]];
type Presence = Record<Provider, { puesta: boolean }>;
const presenceSchema = z.object({ cartesia: z.object({ puesta: z.boolean() }), openrouter: z.object({ puesta: z.boolean() }),
  jamendo: z.object({ puesta: z.boolean() }), freesound: z.object({ puesta: z.boolean() }) });

export function StudioSettings({ quality, initialProviders }: { quality: string; initialProviders: Presence }) {
  const [presence, setPresence] = useState(initialProviders);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [confirmation, setConfirmation] = useState<keyof Presence>();

  async function update(operation: () => Promise<void>, message: string) {
    setPending(true);
    setError("");
    setSuccess("");
    try { await operation(); setSuccess(message); }
    catch (failure) { setError(apiMessage(failure)); }
    finally { setPending(false); }
  }

  function saveQuality(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void update(async () => {
      await mutateApi("PUT", "/api/ajustes", jsonMap, { calidad_imagen: formText(data, "calidad") });
    }, "Preferencia de imagen guardada.");
  }

  function saveKey(provider: keyof Presence, event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const key = formText(new FormData(form), "clave").trim();
    void update(async () => {
      setPresence(await mutateApi("PUT", "/api/claves", presenceSchema, { [provider]: key }));
      form.reset();
    }, "Credencial guardada.");
  }

  return <div className="grid max-w-3xl gap-5">
    <header><h1 className="text-3xl font-extrabold tracking-[-.055em]">Ajustes</h1><p className="mt-2 text-sm text-muted-foreground">Preferencias del estudio y credenciales de generación.</p></header>
    {error && <Alert>{error}</Alert>}
    {success && <Alert tone="success">{success}</Alert>}
    <EditorPanel title="Apariencia">
      <div className="flex items-center justify-between gap-3"><p className="text-sm">Alterná entre tema claro y oscuro.</p><ThemeToggle /></div>
    </EditorPanel>
    <EditorPanel title="Imágenes">
      <form onSubmit={saveQuality} className="grid max-w-sm gap-3">
        <Field><FieldLabel htmlFor="image-quality">Calidad inicial de los proyectos nuevos</FieldLabel><NativeSelect id="image-quality" name="calidad" defaultValue={quality}>
          <option value="low">Baja</option><option value="medium">Media</option><option value="high">Alta</option>
        </NativeSelect></Field>
        <div><SaveButton busy={pending}>Guardar calidad</SaveButton></div>
      </form>
    </EditorPanel>
    <EditorPanel title="Proveedores">
      <div className="grid gap-5 divide-y">
        {providers.map(([provider, name]) => <form key={provider} className="grid gap-3 pb-5 last:pb-0" onSubmit={(event) => saveKey(provider, event)}>
          <div className="flex items-center gap-2"><h3 className="font-extrabold">{name}</h3><Badge className="text-muted-foreground">{presence[provider].puesta ? "Configurada" : "Sin configurar"}</Badge></div>
          <Field><FieldLabel htmlFor={`key-${provider}`}>Clave de {name}</FieldLabel><Input id={`key-${provider}`} name="clave" type="password" autoComplete="new-password" required maxLength={1000} /></Field>
          <div className="flex flex-wrap gap-2"><SaveButton busy={pending}>Guardar clave</SaveButton>
            {presence[provider].puesta && <Button type="button" variant="outline" disabled={pending} onClick={() => setConfirmation(provider)}>Quitar clave</Button>}
          </div>
          {confirmation === provider && <div className="grid gap-2"><Alert tone="info">La generación con {name} requerirá volver a configurar su clave.</Alert>
            <div className="flex flex-wrap gap-2"><Button type="button" variant="outline" disabled={pending} onClick={() => setConfirmation(undefined)}>Volver</Button><Button type="button" variant="destructive" disabled={pending}
              onClick={() => void update(async () => {
                setPresence(await mutateApi("PUT", "/api/claves", presenceSchema, { [provider]: null }));
                setConfirmation(undefined);
              }, "Credencial quitada.")}>Confirmar</Button></div>
          </div>}
        </form>)}
      </div>
    </EditorPanel>
  </div>;
}
