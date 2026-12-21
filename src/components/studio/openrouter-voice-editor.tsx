"use client";
import { useState } from "react";
import { z } from "zod";
import type { EditorActions } from "@/interfaces/editor.interface";
import { apiMessage, readApi, type StudioStep } from "./api";
import { EditorPanel, SaveButton, valueText } from "./editor-fields";
import { EditorSelect, EditorFeedback } from "./editor-controls";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { Field, FieldLabel } from "@/components/ui/field";
import { defaultVoice, speechModel } from "@/schemas/speech.schema";
import type { VoicePresentation } from "@/server/domain/openrouter-voice";

const catalogSchema = z.object({ voces: z.array(z.object({
  id: z.string(), nombre: z.string(), grupo: z.enum(["Femeninas", "Masculinas", "Otras"]),
})).nonempty() });
const voicePath = "pasos/voz/params";
const models = [
  { value: defaultVoice.modelo_openrouter, label: "Eleven v4 Turbo" },
  { value: speechModel.enum["elevenlabs/eleven-v4"], label: "Eleven v4" },
];

export function OpenRouterVoiceEditor({ voice, actions }: { voice: StudioStep; actions: EditorActions }) {
  const [model, setModel] = useState(valueText(voice.params.modelo_openrouter, defaultVoice.modelo_openrouter));
  const [id, setId] = useState(valueText(voice.params.voz_openrouter, defaultVoice.voz_openrouter));
  const [catalog, setCatalog] = useState<VoicePresentation[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const busy = actions.busy || loading;
  const available = catalog.some(row => row.id === id);
  const saved = voice.params.proveedor === "openrouter" && voice.params.modelo_openrouter === model && voice.params.voz_openrouter === id;
  const options = catalog.map(row => ({ value: row.id, label: row.nombre + " · " + row.grupo }));
  if (!catalog.length) options.push({ value: id, label: id + " · consultá el catálogo" });

  async function load() {
    setLoading(true);
    setError("");
    setCatalog([]);
    try {
      const result = await readApi("/api/voces/openrouter?modelo=" + encodeURIComponent(model), catalogSchema);
      setCatalog(result.voces);
    } catch (failure) {
      setError(apiMessage(failure));
    } finally {
      setLoading(false);
    }
  }

  return <EditorPanel title="Voz de OpenRouter" description="Consultá el catálogo y guardá la voz antes de generar. Guardar conserva el audio actual.">
    <form onSubmit={event => {
      event.preventDefault();
      if (busy || !available) return;
      void actions.save(voicePath, { params: { proveedor: "openrouter", modelo_openrouter: model, voz_openrouter: id, modo: "manual" } },
        "Voz manual guardada. Generá solo Voz para aplicarla.");
    }} className="space-y-5">
      <Field>
        <FieldLabel htmlFor="router-model">Modelo de voz</FieldLabel>
        <EditorSelect id="router-model" value={model} onValueChange={next => {
          setModel(next);
          setCatalog([]);
          setError("");
        }} options={models} disabled={busy} />
      </Field>
      <Field>
        <FieldLabel htmlFor="router-voice">Voz</FieldLabel>
        <EditorSelect id="router-voice" value={id} onValueChange={setId} options={options} disabled={busy || !catalog.length} />
      </Field>
      <Button type="button" variant="outline" disabled={busy} onClick={() => void load()}>
        {loading ? "Consultando…" : "Consultar catálogo de OpenRouter"}
      </Button>
      {error && <Alert>{error}</Alert>}
      {catalog.length > 0 && !available && <Alert>Elegí una voz disponible para este modelo.</Alert>}
      <EditorFeedback actions={actions} path={voicePath} />
      <div><SaveButton busy={busy || !available} pending={actions.saving === voicePath}>Guardar voz manual</SaveButton></div>
    </form>
    <Button variant="outline" disabled={busy || !saved || Boolean(error) || (catalog.length > 0 && !available)}
      onClick={() => void actions.run("generar", { tanda: "voz", modo: "pendientes" })}>Generar / reanudar solo Voz</Button>
  </EditorPanel>;
}
