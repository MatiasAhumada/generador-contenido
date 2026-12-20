"use client";

import { EditorialDirectionEditor } from "./editorial-direction-editor";
import { OpenRouterVoiceEditor } from "./openrouter-voice-editor";
import { useState, type FormEvent, type ReactNode } from "react";
import { AudioLines, FileText, Play, Save } from "lucide-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { Alert, Badge, Empty, Spinner } from "@/components/ui/feedback";
import { EDITOR_LIMITS, EFFORT_OPTIONS, FORMAT_OPTIONS, SPEED_OPTIONS } from "@/constants/editor.constant";
import { PROJECT_FORM_LIMITS } from "@/constants/project.constant";
import { useEditorValidation } from "@/hooks/use-editor-validation";
import type { EditorActions } from "@/interfaces/editor.interface";
import { briefFields, materialFields, narrationBlock, rewriteFields, scriptFields, voiceFields } from "@/schemas/editor.schema";
import { EditorCheckbox, EditorDisclosure, EditorFeedback, EditorSelect } from "./editor-controls";
import { apiMessage, idPath, localMedia, readApi, type StudioStep } from "./api";

export type { EditorActions } from "@/interfaces/editor.interface";
export function valueText(value: unknown, fallback = "") { return z.string().safeParse(value).data ?? fallback; }
export function formText(form: FormData, key: string) { return valueText(form.get(key)); }

export function EditorPanel({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return <section className="min-w-0"><Card variant="panel" className="gap-6">
    <CardHeader><CardTitle><h2 className="text-xl leading-snug">{title}</h2></CardTitle>{description && <CardDescription>{description}</CardDescription>}</CardHeader>
    <CardContent className="flex min-w-0 flex-col gap-6">{children}</CardContent>
  </Card></section>;
}

export function SaveButton({ busy, pending = busy, children = "Guardar cambios" }: { busy: boolean; pending?: boolean; children?: ReactNode }) {
  return <Button type="submit" disabled={busy}>{pending ? <Spinner /> : <Save data-icon="inline-start" />}{pending ? "Guardando…" : children}</Button>;
}

function submitted(event: FormEvent<HTMLFormElement>) { event.preventDefault(); return new FormData(event.currentTarget); }

export function MaterialEditor({ source, brief, actions }: { source: StudioStep; brief: StudioStep; actions: EditorActions }) {
  const [text, setText] = useState(valueText(source.params.texto));
  const material = useEditorValidation();
  const briefing = useEditorValidation();
  function save(event: FormEvent<HTMLFormElement>) {
    const form = submitted(event);
    const fields = material.validate(materialFields, { titulo: formText(form, "titulo"), texto: text }, event.currentTarget);
    if (fields) void actions.save("pasos/ingesta/params", { params: fields }, "Material guardado.");
  }
  function saveBrief(event: FormEvent<HTMLFormElement>) {
    const form = submitted(event);
    const fields = briefing.validate(briefFields, { duracion_objetivo_s: Number(form.get("duracion")), formato: formText(form, "formato"), idioma_salida: formText(form, "idioma"), instrucciones: formText(form, "instrucciones") }, event.currentTarget);
    if (fields) void actions.save("pasos/brief/params", { params: fields }, "Brief guardado.");
  }
  return <div className="editor-section-grid">
    <EditorPanel title="Material de origen" description="Una idea, un artículo o tus propias notas. Este texto será la base del guion.">
      <form noValidate onSubmit={save} onChange={material.clear}><FieldGroup className="gap-6">
        <Field><FieldLabel htmlFor="source-title">Título del material</FieldLabel><Input id="source-title" name="titulo" maxLength={EDITOR_LIMITS.title} disabled={actions.busy} defaultValue={valueText(source.params.titulo)} /></Field>
        <Field data-invalid={Boolean(material.errors.texto)}><FieldLabel htmlFor="source-text">Texto de referencia</FieldLabel><Textarea id="source-text" name="texto" rows={10} required maxLength={EDITOR_LIMITS.source} disabled={actions.busy} value={text} onChange={(event) => setText(event.target.value)} aria-invalid={Boolean(material.errors.texto)} aria-describedby="source-text-error source-count" /><FieldError id="source-text-error">{material.errors.texto}</FieldError><FieldDescription id="source-count">{text.length.toLocaleString("es-AR")} caracteres</FieldDescription></Field>
        <EditorFeedback actions={actions} path="pasos/ingesta/params" />
        <div><SaveButton busy={actions.busy} pending={actions.saving === "pasos/ingesta/params"}>Guardar material</SaveButton></div>
      </FieldGroup></form>
    </EditorPanel>
    <EditorPanel title="Brief" description="Definí el formato y las indicaciones que guían la producción.">
      <form noValidate onSubmit={saveBrief} onChange={briefing.clear}><FieldGroup className="gap-6">
        <Field data-invalid={Boolean(briefing.errors.duracion_objetivo_s)}><FieldLabel htmlFor="brief-duration">Duración en segundos</FieldLabel><Input id="brief-duration" name="duracion" type="number" min={PROJECT_FORM_LIMITS.minDuration} max={PROJECT_FORM_LIMITS.maxDuration} defaultValue={Number(brief.params.duracion_objetivo_s ?? 30)} disabled={actions.busy} required aria-invalid={Boolean(briefing.errors.duracion_objetivo_s)} aria-describedby="brief-duration-error" /><FieldError id="brief-duration-error">{briefing.errors.duracion_objetivo_s}</FieldError></Field>
        <Field><FieldLabel htmlFor="brief-format">Formato</FieldLabel><EditorSelect id="brief-format" name="formato" defaultValue={valueText(brief.params.formato, "vertical")} options={FORMAT_OPTIONS} disabled={actions.busy} /></Field>
        <Field data-invalid={Boolean(briefing.errors.idioma_salida)}><FieldLabel htmlFor="brief-language">Idioma (código)</FieldLabel><Input id="brief-language" name="idioma" placeholder="es" defaultValue={valueText(brief.params.idioma_salida, "es")} disabled={actions.busy} required aria-invalid={Boolean(briefing.errors.idioma_salida)} aria-describedby="brief-language-error" /><FieldError id="brief-language-error">{briefing.errors.idioma_salida}</FieldError></Field>
        <Field><FieldLabel htmlFor="brief-instructions">Indicaciones</FieldLabel><Textarea id="brief-instructions" name="instrucciones" maxLength={EDITOR_LIMITS.instructions} defaultValue={valueText(brief.params.instrucciones)} disabled={actions.busy} /></Field>
        <EditorFeedback actions={actions} path="pasos/brief/params" />
        <div><SaveButton busy={actions.busy} pending={actions.saving === "pasos/brief/params"}>Guardar brief</SaveButton></div>
      </FieldGroup></form>
    </EditorPanel>
  </div>;
}

const blocksSchema = z.array(z.object({ id: z.string(), texto: z.string() }));
const sectionsSchema = z.array(z.object({ id: z.string(), bloques: z.array(z.string()).optional(), duracion: z.number().optional() }));
const voicesSchema = z.object({ voces: z.array(z.object({ id: z.string(), nombre: z.string(), idioma: z.string().optional() })) });

function blockText(step: StudioStep, block: { id: string; texto: string }): string {
  const list = blocksSchema.safeParse(step.params.bloques).data;
  const records = z.record(z.string(), z.unknown()).safeParse(step.params.bloques).data ?? {};
  return list?.find((entry) => entry.id === block.id)?.texto ?? z.string().safeParse(records[block.id]).data ?? z.object({ texto: z.string() }).safeParse(records[block.id]).data?.texto ?? block.texto;
}

function ScriptBlock({ block, index, step, actions }: { block: { id: string; texto: string }; index: number; step: StudioStep; actions: EditorActions }) {
  const validation = useEditorValidation();
  function save(event: FormEvent<HTMLFormElement>) {
    const form = submitted(event);
    const fields = validation.validate(narrationBlock, { texto: formText(form, "texto") }, event.currentTarget);
    if (!fields) return;
    const blocks = blocksSchema.parse(step.salidas.bloques).map((entry) => {
      if (entry.id === block.id) return { id: entry.id, texto: fields.texto };
      return { id: entry.id, texto: blockText(step, entry) };
    });
    void actions.save("pasos/guion/params", { params: { bloques: blocks } }, `Bloque ${index + 1} guardado. La próxima generación usará este texto.`, `block:${block.id}`);
  }
  return <form noValidate onSubmit={save} onChange={validation.clear}><FieldGroup>
    <Field data-invalid={Boolean(validation.errors.texto)}><FieldLabel htmlFor={`script-block-${block.id}`}>Bloque {index + 1}</FieldLabel><Textarea id={`script-block-${block.id}`} name="texto" rows={5} defaultValue={blockText(step, block)} maxLength={EDITOR_LIMITS.instructions} disabled={actions.busy} aria-invalid={Boolean(validation.errors.texto)} aria-describedby={`script-block-${block.id}-error`} /><FieldError id={`script-block-${block.id}-error`}>{validation.errors.texto}</FieldError></Field>
    <EditorFeedback actions={actions} path={`block:${block.id}`} /><div><SaveButton busy={actions.busy} pending={actions.saving === `block:${block.id}`}>Guardar bloque {index + 1}</SaveButton></div>
  </FieldGroup></form>;
}

export function ScriptEditor({ step, actions }: { step: StudioStep; actions: EditorActions }) {
  const blocks = blocksSchema.safeParse(step.salidas.bloques).data ?? [];
  const settings = useEditorValidation();
  const rewriting = useEditorValidation();
  function save(event: FormEvent<HTMLFormElement>) {
    const form = submitted(event);
    const fields = settings.validate(scriptFields, { prompt_general: formText(form, "prompt"), modelo: formText(form, "modelo"), esfuerzo: formText(form, "esfuerzo"), guion_propio: form.get("propio") === "on" }, event.currentTarget);
    if (fields) void actions.save("pasos/guion/params", { params: fields }, "Indicaciones del guion guardadas.");
  }
  function rewrite(event: FormEvent<HTMLFormElement>) {
    const form = submitted(event);
    const fields = rewriting.validate(rewriteFields, { bloque: formText(form, "bloque"), peticion: formText(form, "peticion") }, event.currentTarget);
    if (fields) void actions.run("guion/bloques/reescribir", fields);
  }
  return <div className="editor-section-grid">
    <EditorPanel title="Texto de la narración" description="Editá y guardá cada bloque. Generar es siempre una acción aparte.">
      {blocks.length ? <div className="flex flex-col gap-8">
        <Badge>{blocks.length} bloques</Badge>
        {blocks.map((block, index) => <ScriptBlock key={`${block.id}-${blockText(step, block)}`} block={block} index={index} step={step} actions={actions} />)}
        <EditorDisclosure title="Reescribir un bloque con IA"><form noValidate onSubmit={rewrite} onChange={rewriting.clear}><FieldGroup className="gap-6">
          <Field><FieldLabel htmlFor="rewrite-block">Bloque que querés reescribir</FieldLabel><EditorSelect id="rewrite-block" name="bloque" defaultValue={blocks[0].id} options={blocks.map((block, index) => ({ value: block.id, label: `Bloque ${index + 1}` }))} disabled={actions.busy} /></Field>
          <Field data-invalid={Boolean(rewriting.errors.peticion)}><FieldLabel htmlFor="rewrite-request">Qué debe cambiar</FieldLabel><Textarea id="rewrite-request" name="peticion" maxLength={EDITOR_LIMITS.note} disabled={actions.busy} aria-invalid={Boolean(rewriting.errors.peticion)} aria-describedby="rewrite-request-error" /><FieldError id="rewrite-request-error">{rewriting.errors.peticion}</FieldError></Field>
          <div><Button disabled={actions.busy} type="submit" variant="outline">Reescribir bloque</Button></div>
        </FieldGroup></form></EditorDisclosure>
      </div> : <Empty icon={<FileText />} title="Guion pendiente" hint="Guardá el material y generá la etapa para ver los bloques de narración." />}
    </EditorPanel>
    <EditorialDirectionEditor step={step} actions={actions}/>
    <EditorPanel title="Indicaciones del guion" description="Elegí el modelo y orientá la narración antes de generar.">
      <form noValidate onSubmit={save} onChange={settings.clear}><FieldGroup className="gap-6">
        <Field data-invalid={Boolean(settings.errors.modelo)}><FieldLabel htmlFor="script-model">Modelo de Codex</FieldLabel><Input id="script-model" name="modelo" defaultValue={valueText(step.params.modelo) || "gpt-6.1-sol"} disabled={actions.busy} aria-invalid={Boolean(settings.errors.modelo)} aria-describedby="script-model-error" /><FieldError id="script-model-error">{settings.errors.modelo}</FieldError></Field>
        <Field><FieldLabel htmlFor="script-effort">Esfuerzo</FieldLabel><EditorSelect id="script-effort" name="esfuerzo" defaultValue={valueText(step.params.esfuerzo, "high")} options={EFFORT_OPTIONS} disabled={actions.busy} /></Field>
        <Field><FieldLabel htmlFor="script-prompt">Indicaciones para el guion</FieldLabel><Textarea id="script-prompt" name="prompt" maxLength={EDITOR_LIMITS.instructions} defaultValue={valueText(step.params.prompt_general)} disabled={actions.busy} /></Field>
        <EditorCheckbox id="script-own" name="propio" defaultChecked={Boolean(step.params.guion_propio)} disabled={actions.busy}>Usar el material de origen como guion propio</EditorCheckbox>
        <EditorFeedback actions={actions} path="pasos/guion/params" />
        <div><SaveButton busy={actions.busy} pending={actions.saving === "pasos/guion/params"}>Guardar indicaciones</SaveButton></div>
      </FieldGroup></form>
    </EditorPanel>
  </div>;
}

function CartesiaVoiceEditor({ voice, revision, actions }: { voice: StudioStep; revision: StudioStep; actions: EditorActions }) {
  const [selection, setSelection] = useState(valueText(voice.params.voz_id));
  const [catalog, setCatalog] = useState<z.output<typeof voicesSchema>["voces"]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [sample, setSample] = useState("");
  const [speed, setSpeed] = useState(valueText(voice.params.velocidad, "normal"));
  const [sampleError, setSampleError] = useState("");
  const validation = useEditorValidation();
  const audio = localMedia.safeParse(revision.salidas.pista).data ?? localMedia.safeParse(voice.salidas.pista).data;
  const sections = sectionsSchema.safeParse(voice.salidas.secciones).data ?? [];
  async function loadCatalog() {
    setLoading(true); setError("");
    try { const result = await readApi("/api/voces", voicesSchema); setCatalog(result.voces); if (!result.voces.length) setError("El catálogo está vacío."); }
    catch (failure) { setError(apiMessage(failure)); }
    finally { setLoading(false); }
  }
  function parameters(form: HTMLFormElement | null) {
    const fields = validation.validate(voiceFields, { voz_id: selection, velocidad: speed }, form);
    if (!fields) return;
    return { ...(fields.voz_id && { voz_id: fields.voz_id }), velocidad: fields.velocidad };
  }
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = parameters(event.currentTarget);
    if (fields) void actions.save("pasos/voz/params", { params: fields }, "Voz guardada.");
  }
  function preview(form: HTMLFormElement | null) {
    const fields = parameters(form);
    if (!fields) return;
    setSampleError("");
    if (sample.trim().length > EDITOR_LIMITS.sample) { setSampleError("La muestra admite hasta 900 caracteres."); return; }
    void actions.run("voz/previsualizar", { params: fields, ...(sample.trim() && { texto: sample.trim() }) });
  }
  return <div className="editor-section-grid">
    <EditorPanel title="Narración del proyecto" description="El audio y sus secciones aparecen cuando generás la etapa de voz.">
      {(z.array(z.string()).safeParse(voice.salidas.avisos_audio).data ?? []).map((notice, index) => <Alert key={index} tone="info">{notice}</Alert>)}
      {audio && voice.estado === "obsoleto" && <Alert tone="info">Esta narración corresponde a una versión anterior. Generá la etapa para actualizarla.</Alert>}
      {audio ? <div className="flex flex-col gap-6"><audio controls preload="metadata" src={audio} aria-label="Narración del proyecto" className="w-full min-w-0" />
        {sections.map((section, index) => <div key={section.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-4"><div className="flex flex-wrap items-center gap-2"><span className="text-sm font-medium">Sección {index + 1}</span>{section.bloques && <Badge>{section.bloques.length} bloques</Badge>}</div><Button type="button" variant="outline" size="sm" disabled={actions.busy} onClick={() => void actions.run(`voz/secciones/${idPath(section.id)}/regrabar`)}>Regrabar sección</Button></div>)}
      </div> : <Empty icon={<AudioLines />} title="Narración pendiente" hint="Generá la etapa de voz para escuchar la narración completa." />}
    </EditorPanel>
    <EditorPanel title="Configuración de voz" description="Elegí la voz, su velocidad y una muestra para escuchar.">
      <form noValidate onSubmit={save} onChange={validation.clear}><FieldGroup className="gap-6">
        <Field data-invalid={Boolean(validation.errors.voz_id)}><FieldLabel htmlFor="voice-id">ID de voz</FieldLabel><Input id="voice-id" maxLength={EDITOR_LIMITS.voiceId} value={selection} disabled={actions.busy} onChange={(event) => setSelection(event.target.value)} aria-invalid={Boolean(validation.errors.voz_id)} aria-describedby="voice-id-error voice-id-hint" /><FieldDescription id="voice-id-hint">Podés consultar el catálogo o usar un ID conocido.</FieldDescription><FieldError id="voice-id-error">{validation.errors.voz_id}</FieldError></Field>
        <Field><FieldLabel htmlFor="voice-speed">Velocidad</FieldLabel><EditorSelect id="voice-speed" value={speed} onValueChange={setSpeed} options={SPEED_OPTIONS} disabled={actions.busy} /></Field>
        {catalog.length > 0 && <Field><FieldLabel htmlFor="voice-catalog">Voces disponibles</FieldLabel><EditorSelect id="voice-catalog" value={selection} onValueChange={setSelection} options={catalog.map((entry) => ({ value: entry.id, label: `${entry.nombre} · ${entry.idioma ?? ""}` }))} disabled={actions.busy} /></Field>}
        {error && <Alert>{error}</Alert>}
        <Button type="button" variant="outline" disabled={loading || actions.busy} onClick={() => void loadCatalog()}>{loading && <Spinner />}Consultar catálogo</Button>
        <EditorFeedback actions={actions} path="pasos/voz/params" />
        <div><SaveButton busy={actions.busy} pending={actions.saving === "pasos/voz/params"}>Guardar voz</SaveButton></div>
        <EditorDisclosure title="Escuchar una muestra"><FieldGroup>
          <Field><FieldLabel htmlFor="voice-sample">Texto de muestra</FieldLabel><Textarea id="voice-sample" maxLength={EDITOR_LIMITS.sample} placeholder="Opcional" value={sample} disabled={actions.busy} onChange={(event) => setSample(event.target.value)} /></Field>
          {sampleError && <Alert>{sampleError}</Alert>}
          <div><Button type="button" variant="outline" disabled={actions.busy} onClick={(event) => preview(event.currentTarget.form)}><Play data-icon="inline-start" />Generar muestra</Button></div>
        </FieldGroup></EditorDisclosure>
      </FieldGroup></form>
    </EditorPanel>
  </div>;
}

export function VoiceEditor(props: {voice:StudioStep;revision:StudioStep;actions:EditorActions}) { return props.voice.params.proveedor === "openrouter" ? <><OpenRouterVoiceEditor voice={props.voice} actions={props.actions}/>{localMedia.safeParse(props.revision.salidas.pista ?? props.voice.salidas.pista).success && <audio controls src={String(props.revision.salidas.pista ?? props.voice.salidas.pista)} aria-label="Narración del proyecto"/>}</> : <CartesiaVoiceEditor {...props}/>; }
