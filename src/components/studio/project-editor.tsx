"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Ellipsis, MessageSquare, Play, Sparkles } from "lucide-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { editorTab } from "@/constants/studio-tabs.constant";
import { EDITOR_SECTIONS } from "@/constants/editor.constant";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Alert, Badge, Spinner } from "@/components/ui/feedback";
import { Input } from "@/components/ui/input";
import { apiMessage, costSchema, detailSchema, idPath, jsonMap, mutateApi, queuedSchema, readApi, shortTime, type StudioCost, type StudioDetail, type StudioJob } from "./api";
import { EditorPanel, MaterialEditor, SaveButton, ScriptEditor, VoiceEditor, formText, valueText, type EditorActions } from "./editor-fields";
import { ProductionTotal } from "./video-cost";
import { MotionEditor } from "./motion-editor";
import { ReferenceEditor } from "./visual-reference";
import { StoryStyleEditor } from "./story-style-editor";
import { HybridReport } from "./hybrid-report";
import { CastEditor } from "./cast-editor";
import { ImagesEditor, MontageEditor } from "./editor-media";
import { EditorDisclosure, EditorFeedback, EditorSelect } from "./editor-controls";
import { isActive, JobMonitor, stepLabels } from "./job-monitor";

const estimateSchema = z.object({ pasos: z.array(z.string()), segundos: z.number(),
  impedimentos: z.array(z.object({ que: z.string() })) });
const duplicateSchema = z.object({ proyecto: z.object({ id: z.string() }) });
const stateName: Record<string, string> = { pendiente: "Pendiente", bloqueado: "Pendiente", listo: "Listo",
  obsoleto: "Por actualizar", en_cola: "En cola", corriendo: "En proceso", ejecutando: "En proceso" };

function GenerateDialog({ endpoint, disabled, target, simulated, onGenerate, triggerLabel }: {
  endpoint: string; disabled: boolean; target: string; simulated: boolean; onGenerate: (data: object) => Promise<boolean>; triggerLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [estimate, setEstimate] = useState<z.output<typeof estimateSchema>>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [starting, setStarting] = useState(false);
  const [mode, setMode] = useState("pendientes");
  const all = target === "video";

  useEffect(() => {
    if (!open) return;
    const abort = new AbortController();
    void readApi(`${endpoint}/generar?tanda=${target}&modo=${mode}`, estimateSchema, abort.signal).then((result) => {
      if (!abort.signal.aborted) setEstimate(result);
    }).catch((failure) => { if (!abort.signal.aborted) setError(apiMessage(failure)); })
      .finally(() => { if (!abort.signal.aborted) setLoading(false); });
    return () => abort.abort();
  }, [endpoint, mode, open, target]);

  return <Dialog open={open} onOpenChange={(value) => {
    if (starting) return;
    setOpen(value);
    if (value) { setError(""); setEstimate(undefined); setLoading(true); setMode("pendientes"); }
  }}>
    <DialogTrigger asChild><Button variant={all ? "default" : "outline"} className={all ? "flex-1 sm:flex-none" : "w-full sm:w-auto"} disabled={disabled}>
      {all ? <Sparkles data-icon="inline-start" /> : <Play data-icon="inline-start" />}{triggerLabel ?? (all ? "Generar video" : "Generar etapa")}
    </Button></DialogTrigger>
    <DialogContent closeDisabled={starting}>
      <div><DialogTitle>{all ? "Generar video" : "Generar etapa"}</DialogTitle><DialogDescription>Revisá las etapas pendientes antes de iniciar.</DialogDescription></div>
      {simulated && <Alert tone="info">Esta generación usa proveedores de IA simulados.</Alert>}
      <Field><FieldLabel htmlFor={`mode-${target}`}>Qué generar</FieldLabel><EditorSelect id={`mode-${target}`} value={mode} disabled={starting} onValueChange={(selection) => {
        setEstimate(undefined);
        setError("");
        setLoading(true);
        setMode(selection);
      }} options={[{ value: "pendientes", label: "Etapas pendientes y desactualizadas" }, { value: "todo", label: "Volver a generar" }]} /></Field>
      {loading && <p className="flex items-center gap-2 text-sm" role="status"><Spinner /> Calculando la generación…</p>}
      {error && <Alert>{error}</Alert>}
      {estimate && <div className="grid gap-3">
        <p className="text-sm font-semibold">{estimate.pasos.length ? estimate.pasos.map((step) => stepLabels[step] ?? step).join(" · ") : "Todas las etapas de esta tanda están al día."}</p>
        {estimate.pasos.length > 0 && <p className="text-sm text-muted-foreground">Tiempo estimado {shortTime(estimate.segundos)}</p>}
        {estimate.impedimentos.map(({ que }) => <Alert key={que}>{que}</Alert>)}
      </div>}
      <div className="flex flex-wrap justify-end gap-2">
        <DialogClose asChild><Button variant="outline" disabled={starting}>Volver</Button></DialogClose>
        <Button type="button" disabled={disabled || starting || !estimate?.pasos.length || !!estimate.impedimentos.length} onClick={async () => {
          setStarting(true);
          if (await onGenerate({ tanda: target, modo: mode })) setOpen(false);
          else setError("La generación no pudo iniciarse. Revisá el mensaje del editor.");
          setStarting(false);
        }}>{starting ? <Spinner /> : <Play data-icon="inline-start" />}Iniciar generación</Button>
      </div>
    </DialogContent>
  </Dialog>;
}

export function ProjectEditor({ initial, initialCost, simulated }: { initial: StudioDetail; initialCost: StudioCost; simulated: boolean }) {
  const router = useRouter();
  const tab = editorTab(useSearchParams().get("tab"));
  const activeTab = EDITOR_SECTIONS.find((item) => item.id === tab) ?? EDITOR_SECTIONS[0];
  const [detail, setDetail] = useState(initial);
  const [cost, setCost] = useState(initialCost);
  const [tracked, setTracked] = useState(initial.trabajos.find(isActive)?.id);
  const [jobActive, setJobActive] = useState(Boolean(initial.trabajos.find(isActive)));
  const [visualRevision, setVisualRevision] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState<string>();
  const [feedback, setFeedback] = useState<EditorActions["feedback"]>();
  const [options, setOptions] = useState(false);
  const [trashConfirm, setTrashConfirm] = useState(false);
  const [optionError, setOptionError] = useState("");
  const lock = useRef(false);
  const endpoint = `/api/proyectos/${idPath(initial.proyecto.id)}`;
  const busy = pending || jobActive;

  const refresh = useCallback(async () => {
    const [next, costs] = await Promise.all([readApi(endpoint, detailSchema), readApi(`${endpoint}/coste`, costSchema)]);
    setDetail(next);
    setCost(costs);
  }, [endpoint]);

  const onTerminal = useCallback((job: StudioJob) => {
    setVisualRevision((revision) => revision + 1);
    void refresh().catch((failure) => setError(apiMessage(failure))).finally(() => setJobActive(false));
    if (job.estado_interno === "succeeded" && job.nombre === "pipeline" && job.paso === "render") {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", "montaje");
      window.history.replaceState(null, "", url);
    }
  }, [refresh]);

  async function perform(operation: () => Promise<void>, onError: (message: string) => void = setError) {
    if (lock.current) return false;
    lock.current = true;
    setPending(true);
    setError("");
    setFeedback(undefined);
    setOptionError("");
    try { await operation(); return true; }
    catch (failure) { onError(apiMessage(failure)); return false; }
    finally { lock.current = false; setPending(false); }
  }

  async function save(path: string, data: object, message = "Cambios guardados.", method: "PUT" | "POST" = "PUT", feedbackKey = path) {
    if (lock.current) return false;
    setSaving(feedbackKey);
    const saved = await perform(async () => {
      await mutateApi(method, `${endpoint}/${path}`, jsonMap, data);
      await refresh();
      setFeedback({ path: feedbackKey, notice: message });
    }, (error) => setFeedback({ path: feedbackKey, error }));
    setSaving(undefined);
    return saved;
  }

  async function run(path: string, data = {}) {
    return perform(async () => {
      const job = await mutateApi("POST", `${endpoint}/${path}`, queuedSchema, data, crypto.randomUUID());
      setTracked(job.trabajo_id);
      setJobActive(true);
    });
  }

  async function projectAction(action: "rename" | "duplicate" | "trash", event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    const name = event ? formText(new FormData(event.currentTarget), "nombre").trim() : "";
    await perform(async () => {
      if (action === "rename") {
        await mutateApi("PUT", endpoint, jsonMap, { nombre: name });
        await refresh();
        setOptions(false);
      } else if (action === "duplicate") {
        const result = await mutateApi("POST", `${endpoint}/duplicar`, duplicateSchema);
        setOptions(false);
        router.push(`/proyecto/${idPath(result.proyecto.id)}`);
      } else {
        await mutateApi("DELETE", endpoint, jsonMap);
        setOptions(false);
        router.replace("/papelera");
      }
      router.refresh();
    }, setOptionError);
  }

  const actions: EditorActions = { endpoint, busy, saving, feedback, save: (path, fields, message, feedbackKey) => save(path, fields, message, "PUT", feedbackKey), run: async (path, data) => { await run(path, data); } };
  function step(id: string) { return detail.pasos.find((item) => item.id === id)!; }

  return <div className="grid min-w-0 grid-cols-1 gap-6 sm:gap-8">
    <Button asChild variant="ghost" size="sm" className="w-fit"><Link href="/studio"><ArrowLeft data-icon="inline-start" />Proyectos</Link></Button>
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0">
        <p className="mb-3 hidden text-xs font-semibold tracking-[.12em] text-muted-foreground sm:block">PROYECTO</p>
        <h1 className="break-words text-[32px] font-semibold leading-tight tracking-[-.02em] [overflow-wrap:anywhere] sm:text-[40px]">{detail.proyecto.nombre}</h1>
        <div className="mt-2 flex flex-wrap items-center gap-3"><p className="text-sm text-muted-foreground">{valueText(step("brief").params.formato, "vertical") === "horizontal" ? "Horizontal · 16:9" : "Vertical · 9:16"} · {Number(step("brief").params.duracion_objetivo_s ?? 30)} s</p>{simulated && <Badge>IA simulada</Badge>}</div>
      </div>
      <div className="flex w-full items-center gap-2 sm:w-auto">
        <GenerateDialog endpoint={endpoint} disabled={busy} target="video" simulated={simulated} onGenerate={(data) => run("generar", data)} />
        <Dialog open={options} onOpenChange={(open) => {
          if (!pending) { setOptions(open); setTrashConfirm(false); setOptionError(""); }
        }}>
          <DialogTrigger asChild><Button variant="outline" size="icon" aria-label="Opciones del proyecto" title="Opciones del proyecto"><Ellipsis /></Button></DialogTrigger>
          <DialogContent>
            <div><DialogTitle>Opciones del proyecto</DialogTitle><DialogDescription>Renombrá, duplicá o mové el proyecto a la papelera.</DialogDescription></div>
            <form className="grid gap-3" onSubmit={(event) => void projectAction("rename", event)}><FieldGroup>
              <Field><FieldLabel htmlFor="rename-project">Nombre</FieldLabel><Input id="rename-project" name="nombre" defaultValue={detail.proyecto.nombre} maxLength={120} required /></Field>
              <div><SaveButton busy={busy}>Guardar nombre</SaveButton></div>
            </FieldGroup></form>
            {optionError && !trashConfirm && <Alert>{optionError}</Alert>}
            <div className="flex flex-wrap gap-2 border-t pt-4">
              <Button asChild variant="outline"><Link href={`/asistente?proyecto=${idPath(detail.proyecto.id)}`}><MessageSquare data-icon="inline-start" />Consultar al asistente</Link></Button>
              <Button variant="outline" type="button" disabled={busy} onClick={() => void projectAction("duplicate")}>Duplicar proyecto</Button>
              <AlertDialog open={trashConfirm} onOpenChange={(value) => { if (!busy) { setTrashConfirm(value); setOptionError(""); } }}>
                <AlertDialogTrigger asChild><Button variant="destructive" type="button" disabled={busy}>Mover a la papelera</Button></AlertDialogTrigger>
                <AlertDialogContent onEscapeKeyDown={(event) => { if (busy) event.preventDefault(); }}>
                  <AlertDialogTitle>¿Mover a la papelera?</AlertDialogTitle>
                  <AlertDialogDescription>El proyecto <strong className="break-words [overflow-wrap:anywhere]">{detail.proyecto.nombre}</strong> dejará de aparecer en tu biblioteca. Podés recuperarlo desde la papelera.</AlertDialogDescription>
                  {optionError && <Alert>{optionError}</Alert>}
                  <div className="flex flex-wrap justify-end gap-3"><AlertDialogCancel asChild><Button variant="outline" disabled={busy}>Volver</Button></AlertDialogCancel><Button variant="destructive" onClick={() => void projectAction("trash")} disabled={busy}>{busy && <Spinner />}Confirmar traslado</Button></div>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </header>
    {tracked && <JobMonitor key={tracked} id={tracked} onTerminal={onTerminal} />}
    {error && <Alert>{error}</Alert>}
    <Tabs value={tab} className="flex min-w-0 flex-col gap-6 sm:gap-8" onValueChange={(value) => {
      const url = new URL(window.location.href);
      if (editorTab(url.searchParams.get("tab")) === value) return;
      setFeedback(undefined);
      setError("");
      if (value === "material") url.searchParams.delete("tab");
      else url.searchParams.set("tab", value);
      window.history.pushState(null, "", url);
    }}>
      <TabsList aria-label="Etapas del editor" className="sticky top-0 z-10">
        {EDITOR_SECTIONS.map(({ id, label, icon: Icon }) => <TabsTrigger key={id} value={id}><Icon aria-hidden="true" />{label}</TabsTrigger>)}
      </TabsList>
      <header className="flex items-center justify-between gap-4">
        <div className="min-w-0"><p className="text-xs font-medium text-muted-foreground">ETAPA {activeTab.number} / 05</p><div className="mt-1 flex flex-wrap items-center gap-2"><h2 className="text-xl font-semibold sm:text-2xl">{activeTab.label}</h2><Badge>{stateName[step(activeTab.step).estado] ?? step(activeTab.step).estado}</Badge></div><p className="mt-2 hidden max-w-xl text-sm leading-relaxed text-muted-foreground sm:block">{activeTab.description}</p></div>
        <div className="shrink-0"><GenerateDialog key={activeTab.stage} endpoint={endpoint} disabled={busy} target={activeTab.stage} simulated={simulated} onGenerate={(data) => run("generar", data)} /></div>
      </header>
      <TabsContent value="material">{step("assets").params.modo_visual !== "automatico" && <><StoryStyleEditor endpoint={endpoint} busy={busy} refresh={() => void refresh()} /><CastEditor endpoint={endpoint} busy={busy} refresh={() => void refresh()} /><ReferenceEditor endpoint={endpoint} busy={busy} refresh={() => void refresh()} /></>}<MaterialEditor key={`${step("ingesta").version}-${step("brief").version}`} source={step("ingesta")} brief={step("brief")} actions={actions} /></TabsContent>
      <TabsContent value="guion"><ScriptEditor key={step("guion").version} step={step("guion")} actions={actions} /></TabsContent>
      <TabsContent value="voz"><VoiceEditor key={step("voz").version} voice={step("voz")} revision={step("revision_audio")} actions={actions} /></TabsContent>
      <TabsContent value="imagenes">{step("assets").params.modo_visual === "automatico" ? <div className="rounded-xl border p-4 text-sm"><p className="font-semibold">Caricatura 2D animada</p><p className="mt-1 text-muted-foreground">Codex dirige personajes, acciones y cortes a partir de la idea. Podés corregir el material o el guion y regenerar solo las etapas pendientes.</p><p className="mt-2">{Array.isArray(step("assets").salidas.escenas) ? (step("assets").salidas.escenas as unknown[]).length : 0} escenas preparadas</p></div> : <><HybridReport project={detail.proyecto.id} busy={busy} revision={visualRevision} refresh={() => void refresh()} /><div className="mb-5"><MotionEditor key={detail.proyecto.id} endpoint={endpoint} params={{ plan_movimiento: step("assets").salidas.plan_movimiento ?? step("guion").salidas.plan_movimiento, ...step("assets").params, ...step("callouts").params }} count={Number(step("brief").params.duracion_objetivo_s ?? 30) / 5} busy={busy} refresh={() => void refresh()} /></div><ImagesEditor key={step("assets").version} assets={step("assets")} actions={actions} refreshKey={visualRevision} /></>}</TabsContent>
      <TabsContent value="montaje"><MontageEditor key={`${step("callouts").version}-${step("render").version}-${detail.video.vista}`} video={detail.video} graphics={step("callouts")} render={step("render")} actions={actions} mountAction={<GenerateDialog endpoint={endpoint} disabled={busy} target="montaje" simulated={simulated} onGenerate={(data) => run("generar", data)} triggerLabel="Generar montaje" />} /></TabsContent>
    </Tabs>
    <EditorDisclosure title="Estado del proyecto y consumo">
        <aside aria-label="Estado del proyecto" className="grid min-w-0 gap-6 md:grid-cols-2">
          <EditorPanel title="Etapas">
            <ul className="divide-y">
              {detail.pasos.map((item) => <li key={item.id} className="py-2.5 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                  <span className="text-sm font-semibold">{stepLabels[item.id] ?? item.id}</span>
                  <Badge className={item.estado === "listo" ? "text-[var(--success)]" : "text-muted-foreground"}>{stateName[item.estado] ?? item.estado}</Badge>
                </div>
                {item.versiones.length > 0 && <EditorDisclosure title={`Versión ${item.version} · ${stepLabels[item.id] ?? item.id}`}>
                  <ul className="mt-1 flex flex-col gap-1">
                    {[...item.versiones].reverse().map((version) => <li key={version.n} className="flex items-center justify-between gap-2"><span>Versión {version.n}</span>
                      {version.activa ? <span>Activa</span> : <Button type="button" size="sm" variant="ghost" disabled={busy}
                        onClick={() => void save(`pasos/${item.id}/revertir`, { version: version.n }, "Versión restaurada.", "POST")}>Activar</Button>}
                    </li>)}
                  </ul>
                  <EditorFeedback actions={actions} path={`pasos/${item.id}/revertir`} />
                </EditorDisclosure>}
              </li>)}
            </ul>
          </EditorPanel>
          {(detail.video.vista || detail.video.vence || detail.video.estado === "vencido") && <ProductionTotal cost={cost} simulated={simulated} />}
        </aside>
    </EditorDisclosure>
  </div>;
}
