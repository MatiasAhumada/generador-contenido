"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { AudioLines, FileText, Play, Save } from "lucide-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Alert, Badge, Empty, Spinner } from "@/components/ui/feedback";
import { apiMessage, idPath, localMedia, readApi, type StudioStep } from "./api";

export interface EditorActions {
  endpoint: string;
  busy: boolean;
  save: (path: string, data: object, message?: string) => Promise<boolean>;
  run: (path: string, data?: object) => Promise<void>;
}

export function valueText(value: unknown, fallback = "") { return z.string().safeParse(value).data ?? fallback; }
export function formText(form: FormData, key: string) { return valueText(form.get(key)); }

export function EditorPanel({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return <section className="surface min-w-0 p-4 sm:p-6">
    <h2 className="text-lg font-extrabold tracking-tight">{title}</h2>
    {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
    <div className="mt-4 sm:mt-5">{children}</div>
  </section>;
}

export function SaveButton({ busy, children = "Guardar cambios" }: { busy: boolean; children?: ReactNode }) {
  return <Button type="submit" disabled={busy}>{busy ? <Spinner /> : <Save data-icon="inline-start" />}{children}</Button>;
}

function submitted(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  return new FormData(event.currentTarget);
}

export function MaterialEditor({ source, brief, actions }: { source: StudioStep; brief: StudioStep; actions: EditorActions }) {
  const [text, setText] = useState(valueText(source.params.texto));
  const save = (event: FormEvent<HTMLFormElement>) => {
    const form = submitted(event);
    void actions.save("pasos/ingesta/params", { params: { titulo: formText(form, "titulo"), texto: formText(form, "texto") } }, "Material guardado.");
  };
  const saveBrief = (event: FormEvent<HTMLFormElement>) => {
    const form = submitted(event);
    void actions.save("pasos/brief/params", { params: { duracion_objetivo_s: Number(form.get("duracion")), formato: formText(form, "formato"),
      idioma_salida: formText(form, "idioma").trim(), instrucciones: formText(form, "instrucciones") } }, "Brief guardado.");
  };
  return <>
    <EditorPanel title="Material de origen" description="Pegá una idea, un artículo o una transcripción para construir el guion.">
      <form onSubmit={save}><FieldGroup>
        <Field><FieldLabel htmlFor="source-title">Título del material</FieldLabel><Input id="source-title" name="titulo" maxLength={1000} defaultValue={valueText(source.params.titulo)} /></Field>
        <Field><FieldLabel htmlFor="source-text">Texto de referencia</FieldLabel><Textarea id="source-text" name="texto" className="min-h-43" required maxLength={400000}
          value={text} onChange={(event) => setText(event.target.value)} />
          <p className="text-right text-xs text-muted-foreground">{text.length.toLocaleString("es-AR")} caracteres</p>
        </Field>
        <div><SaveButton busy={actions.busy}>Guardar material</SaveButton></div>
      </FieldGroup></form>
    </EditorPanel>
    <EditorPanel title="Brief" description="Definí la duración, el idioma y las indicaciones para el video.">
      <form onSubmit={saveBrief}><FieldGroup>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field><FieldLabel htmlFor="brief-duration">Duración en segundos</FieldLabel><Input id="brief-duration" name="duracion" type="number" min="10" max="7200" defaultValue={Number(brief.params.duracion_objetivo_s ?? 30)} required /></Field>
          <Field><FieldLabel htmlFor="brief-format">Formato</FieldLabel><NativeSelect id="brief-format" name="formato" defaultValue={valueText(brief.params.formato, "vertical")}><option value="vertical">Vertical · 9:16</option><option value="horizontal">Horizontal · 16:9</option></NativeSelect></Field>
          <Field><FieldLabel htmlFor="brief-language">Idioma (código)</FieldLabel><Input id="brief-language" name="idioma" pattern="[a-z]{2,3}(-[A-Za-z0-9]{2,8})*" placeholder="es" defaultValue={valueText(brief.params.idioma_salida, "es")} required /></Field>
        </div>
        <Field><FieldLabel htmlFor="brief-instructions">Indicaciones</FieldLabel><Textarea id="brief-instructions" name="instrucciones" maxLength={50000} defaultValue={valueText(brief.params.instrucciones)} /></Field>
        <div><SaveButton busy={actions.busy}>Guardar brief</SaveButton></div>
      </FieldGroup></form>
    </EditorPanel>
  </>;
}

const blocksSchema = z.array(z.object({ id: z.string(), texto: z.string() }));
const sectionsSchema = z.array(z.object({ id: z.string(), bloques: z.array(z.string()).optional(), duracion: z.number().optional() }));
const voicesSchema = z.object({ voces: z.array(z.object({ id: z.string(), nombre: z.string(), idioma: z.string().optional() })) });

export function ScriptEditor({ step, actions }: { step: StudioStep; actions: EditorActions }) {
  const blocks = blocksSchema.safeParse(step.salidas.bloques).data ?? [];
  function save(event: FormEvent<HTMLFormElement>) {
    const form = submitted(event);
    void actions.save("pasos/guion/params", { params: { prompt_general: formText(form, "prompt"), modelo: formText(form, "modelo").trim(),
      esfuerzo: formText(form, "esfuerzo"), guion_propio: form.get("propio") === "on" } }, "Indicaciones del guion guardadas.");
  }
  function rewrite(event: FormEvent<HTMLFormElement>) {
    const form = submitted(event);
    void actions.run("guion/bloques/reescribir", { bloque: formText(form, "bloque"), peticion: formText(form, "peticion") });
  }
  return <>
    <EditorPanel title="Guion" description="Configurá la narración y revisá el texto por bloques.">
      <form onSubmit={save}><FieldGroup>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field><FieldLabel htmlFor="script-model">Modelo de Codex</FieldLabel><Input id="script-model" name="modelo" list="script-models" defaultValue={valueText(step.params.modelo) || "gpt-6.1-sol"} required pattern="(gpt-[a-z0-9][a-z0-9.\-]{0,63}|haiku|sonnet|opus)" />
            <datalist id="script-models"><option value="gpt-6-luna" /><option value="gpt-6.1-sol" /><option value="gpt-6-astra" /></datalist>
          </Field>
          <Field><FieldLabel htmlFor="script-effort">Esfuerzo</FieldLabel><NativeSelect id="script-effort" name="esfuerzo" defaultValue={valueText(step.params.esfuerzo, "high")}>
            <option value="low">Bajo</option><option value="medium">Medio</option><option value="high">Alto</option><option value="xhigh">Muy alto</option><option value="max">Máximo</option>
          </NativeSelect></Field>
        </div>
        <Field><FieldLabel htmlFor="script-prompt">Indicaciones para el guion</FieldLabel><Textarea id="script-prompt" name="prompt" maxLength={50000} defaultValue={valueText(step.params.prompt_general)} /></Field>
        <label className="flex items-center gap-2 text-sm"><input className="size-4 accent-primary" name="propio" type="checkbox" defaultChecked={step.params.guion_propio === true} /> Usar el material de origen como guion propio</label>
        <div><SaveButton busy={actions.busy} /></div>
      </FieldGroup></form>
    </EditorPanel>
    <EditorPanel title="Texto de la narración">
      {blocks.length ? <div className="grid gap-4">
        {blocks.map((block, index) => <article className="rounded-lg border bg-background p-4" key={block.id}>
          <h3 className="mb-2 text-xs font-bold text-muted-foreground">Bloque {index + 1}</h3><p className="whitespace-pre-wrap break-words text-sm leading-6">{block.texto}</p>
        </article>)}
        <form onSubmit={rewrite} className="grid gap-3 border-t pt-4">
          <Field><FieldLabel htmlFor="rewrite-block">Bloque que querés reescribir</FieldLabel><NativeSelect id="rewrite-block" name="bloque">{blocks.map((block, index) => <option key={block.id} value={block.id}>Bloque {index + 1}</option>)}</NativeSelect></Field>
          <Field><FieldLabel htmlFor="rewrite-request">Qué debe cambiar</FieldLabel><Textarea id="rewrite-request" name="peticion" maxLength={6000} required /></Field>
          <div><Button disabled={actions.busy} type="submit" variant="outline">Reescribir bloque</Button></div>
        </form>
      </div> : <Empty icon={<FileText />} title="Guion pendiente" hint="Guardá el material y generá la etapa para ver los bloques de narración." />}
    </EditorPanel>
  </>;
}

export function VoiceEditor({ voice, revision, actions }: { voice: StudioStep; revision: StudioStep; actions: EditorActions }) {
  const [selection, setSelection] = useState(valueText(voice.params.voz_id));
  const [catalog, setCatalog] = useState<z.output<typeof voicesSchema>["voces"]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [sample, setSample] = useState("");
  const [speed, setSpeed] = useState(valueText(voice.params.velocidad, "normal"));
  const audio = localMedia.safeParse(revision.salidas.pista).data ?? localMedia.safeParse(voice.salidas.pista).data;
  const sections = sectionsSchema.safeParse(voice.salidas.secciones).data ?? [];
  const parameters = { ...(selection.trim() && { voz_id: selection.trim() }), velocidad: speed };

  async function loadCatalog() {
    setLoading(true);
    setError("");
    try {
      const result = await readApi("/api/voces", voicesSchema);
      setCatalog(result.voces);
      if (!result.voces.length) setError("El catálogo está vacío.");
    } catch (failure) { setError(apiMessage(failure)); }
    finally { setLoading(false); }
  }

  return <>
    <EditorPanel title="Configuración de voz" description="Elegí la voz de la narración y escuchá una muestra.">
      <form onSubmit={(event) => {
        event.preventDefault();
        void actions.save("pasos/voz/params", { params: parameters }, "Voz guardada.");
      }}><FieldGroup>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field><FieldLabel htmlFor="voice-id">ID de voz</FieldLabel><Input id="voice-id" maxLength={128} value={selection} onChange={(event) => setSelection(event.target.value)} /></Field>
          <Field><FieldLabel htmlFor="voice-speed">Velocidad</FieldLabel><NativeSelect id="voice-speed" value={speed} onChange={(event) => setSpeed(event.target.value)}>
            <option value="slowest">Muy lenta</option><option value="slow">Lenta</option><option value="normal">Normal</option><option value="fast">Rápida</option><option value="fastest">Muy rápida</option>
          </NativeSelect></Field>
        </div>
        {catalog.length > 0 && <Field><FieldLabel htmlFor="voice-catalog">Voces disponibles</FieldLabel><NativeSelect id="voice-catalog" value={catalog.some((item) => item.id === selection) ? selection : ""} onChange={(event) => setSelection(event.target.value)}>
          <option value="">Elegí una voz</option>{catalog.map((item) => <option key={item.id} value={item.id}>{item.nombre}{item.idioma ? ` · ${item.idioma}` : ""}</option>)}
        </NativeSelect></Field>}
        {error && <Alert>{error}</Alert>}
        <div className="flex flex-wrap gap-2"><SaveButton busy={actions.busy} /><Button type="button" variant="outline" disabled={loading} onClick={() => void loadCatalog()}>{loading && <Spinner />}Consultar catálogo</Button></div>
        <Field><FieldLabel htmlFor="voice-sample">Texto de muestra</FieldLabel><Textarea id="voice-sample" maxLength={900} placeholder="Opcional" value={sample} onChange={(event) => setSample(event.target.value)} /></Field>
        <div><Button type="button" variant="outline" disabled={actions.busy} onClick={() => void actions.run("voz/previsualizar", { params: parameters, ...(sample.trim() && { texto: sample.trim() }) })}><Play data-icon="inline-start" />Generar muestra</Button></div>
      </FieldGroup></form>
    </EditorPanel>
    <EditorPanel title="Narración del proyecto">
      {audio ? <div className="grid gap-4">
        <audio controls preload="metadata" src={audio} aria-label="Narración del proyecto" className="w-full" />
        {sections.map((section, index) => <div key={section.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2">
          <div className="flex flex-wrap items-center gap-2"><span className="text-sm font-semibold">Sección {index + 1}</span>{section.bloques && <Badge className="text-muted-foreground">{section.bloques.length} bloques</Badge>}</div>
          <Button type="button" variant="outline" size="sm" disabled={actions.busy} onClick={() => void actions.run(`voz/secciones/${idPath(section.id)}/regrabar`)}>Regrabar sección</Button>
        </div>)}
      </div> : <Empty icon={<AudioLines />} title="Narración pendiente" hint="Generá la etapa de voz para escuchar la narración completa." />}
    </EditorPanel>
  </>;
}
