"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Tabs } from "radix-ui";
import { ArrowLeft, AudioLines, Clapperboard, Ellipsis, FileText, Images, MessageSquare, NotebookPen, Play, Sparkles } from "lucide-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { editorTab } from "@/constants/studio-tabs.constant";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Alert, Badge, Spinner } from "@/components/ui/feedback";
import { Input, NativeSelect } from "@/components/ui/input";
import { apiMessage, costSchema, detailSchema, idPath, jsonMap, mutateApi, queuedSchema, readApi, shortTime, usd, type StudioCost, type StudioDetail, type StudioJob } from "./api";
import { EditorPanel, MaterialEditor, SaveButton, ScriptEditor, VoiceEditor, formText, valueText, type EditorActions } from "./editor-fields";
import { ImagesEditor, MontageEditor } from "./editor-media";
import { isActive, JobMonitor, stepLabels } from "./job-monitor";

const tabs = [
  { id: "material", label: "Material", icon: NotebookPen, stage: "origen" },
  { id: "guion", label: "Guion", icon: FileText, stage: "guion" },
  { id: "voz", label: "Voz", icon: AudioLines, stage: "voz" },
  { id: "imagenes", label: "Imágenes", icon: Images, stage: "imagenes" },
  { id: "montaje", label: "Montaje", icon: Clapperboard, stage: "montaje" },
] as const;

const estimateSchema = z.object({ pasos: z.array(z.string()), segundos: z.number(), estimado_usd: z.string().nullable(),
  impedimentos: z.array(z.object({ que: z.string() })) });
const duplicateSchema = z.object({ proyecto: z.object({ id: z.string() }) });
const stateName: Record<string, string> = { pendiente: "Pendiente", bloqueado: "Pendiente", listo: "Listo",
  obsoleto: "Por actualizar", en_cola: "En cola", corriendo: "En proceso", ejecutando: "En proceso" };

function GenerateDialog({ endpoint, disabled, target, onGenerate }: {
  endpoint: string; disabled: boolean; target: string; onGenerate: (data: object) => Promise<boolean>;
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
      {all ? <Sparkles data-icon="inline-start" /> : <Play data-icon="inline-start" />}{all ? "Generar video" : "Generar etapa"}
    </Button></DialogTrigger>
    <DialogContent>
      <div><DialogTitle>{all ? "Generar video" : "Generar etapa"}</DialogTitle><DialogDescription>Revisá las etapas pendientes y la estimación antes de iniciar.</DialogDescription></div>
      <Field><FieldLabel htmlFor={`mode-${target}`}>Qué generar</FieldLabel><NativeSelect id={`mode-${target}`} value={mode} disabled={starting} onChange={(event) => {
        setEstimate(undefined);
        setError("");
        setLoading(true);
        setMode(event.target.value);
      }}><option value="pendientes">Etapas pendientes y desactualizadas</option><option value="todo">{all ? "Volver a generar el video completo" : "Volver a generar esta etapa"}</option></NativeSelect></Field>
      {loading && <p className="flex items-center gap-2 text-sm" role="status"><Spinner /> Calculando la generación…</p>}
      {error && <Alert>{error}</Alert>}
      {estimate && <div className="grid gap-3">
        <p className="text-sm font-semibold">{estimate.pasos.length ? estimate.pasos.map((step) => stepLabels[step] ?? step).join(" · ") : "Todas las etapas de esta tanda están al día."}</p>
        {estimate.pasos.length > 0 && <p className="text-sm text-muted-foreground">Tiempo estimado {shortTime(estimate.segundos)}{estimate.estimado_usd ? ` · ${usd(estimate.estimado_usd)} estimados` : ""}</p>}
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

export function ProjectEditor({ initial, initialCost }: { initial: StudioDetail; initialCost: StudioCost }) {
  const router = useRouter();
  const tab = editorTab(useSearchParams().get("tab"));
  const activeTab = tabs.find((item) => item.id === tab) ?? tabs[0];
  const [detail, setDetail] = useState(initial);
  const [cost, setCost] = useState(initialCost);
  const [tracked, setTracked] = useState(initial.trabajos.find(isActive)?.id);
  const [jobActive, setJobActive] = useState(Boolean(initial.trabajos.find(isActive)));
  const [visualRevision, setVisualRevision] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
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

  async function perform(operation: () => Promise<void>, onError = setError) {
    if (lock.current) return false;
    lock.current = true;
    setPending(true);
    setError("");
    setNotice("");
    setOptionError("");
    try { await operation(); return true; }
    catch (failure) { onError(apiMessage(failure)); return false; }
    finally { lock.current = false; setPending(false); }
  }

  async function save(path: string, data: object, message = "Cambios guardados.", method: "PUT" | "POST" = "PUT") {
    return perform(async () => {
      await mutateApi(method, `${endpoint}/${path}`, jsonMap, data);
      await refresh();
      setNotice(message);
    });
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

  const actions: EditorActions = { endpoint, busy, save, run: async (path, data) => { await run(path, data); } };
  function step(id: string) { return detail.pasos.find((item) => item.id === id)!; }

  return <div className="grid min-w-0 gap-5">
    <Button asChild variant="ghost" size="sm" className="w-fit"><Link href="/studio"><ArrowLeft data-icon="inline-start" />Proyectos</Link></Button>
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0">
        <h1 className="break-words text-3xl font-extrabold tracking-[-.055em] sm:text-4xl">{detail.proyecto.nombre}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{valueText(step("brief").params.formato, "vertical") === "horizontal" ? "Horizontal · 16:9" : "Vertical · 9:16"} · {Number(step("brief").params.duracion_objetivo_s ?? 30)} s</p>
      </div>
      <div className="flex w-full items-center gap-2 sm:w-auto">
        <GenerateDialog endpoint={endpoint} disabled={busy} target="video" onGenerate={(data) => run("generar", data)} />
        <Dialog open={options} onOpenChange={(open) => {
          if (!pending) { setOptions(open); setTrashConfirm(false); setOptionError(""); }
        }}>
          <DialogTrigger asChild><Button variant="outline" size="icon" aria-label="Opciones del proyecto" title="Opciones del proyecto"><Ellipsis /></Button></DialogTrigger>
          <DialogContent>
            <div><DialogTitle>Opciones del proyecto</DialogTitle><DialogDescription>Renombrá, duplicá o mové el proyecto a la papelera.</DialogDescription></div>
            <form className="grid gap-3" onSubmit={(event) => void projectAction("rename", event)}>
              <Field><FieldLabel htmlFor="rename-project">Nombre</FieldLabel><Input id="rename-project" name="nombre" defaultValue={detail.proyecto.nombre} maxLength={120} required /></Field>
              <div><SaveButton busy={busy}>Guardar nombre</SaveButton></div>
            </form>
            {optionError && <Alert>{optionError}</Alert>}
            <div className="flex flex-wrap gap-2 border-t pt-4">
              <Button asChild variant="outline"><Link href={`/asistente?proyecto=${idPath(detail.proyecto.id)}`}><MessageSquare data-icon="inline-start" />Consultar al asistente</Link></Button>
              <Button variant="outline" type="button" disabled={busy} onClick={() => void projectAction("duplicate")}>Duplicar proyecto</Button>
              <Button variant="outline" className="text-destructive" type="button" disabled={busy} onClick={() => setTrashConfirm(true)}>Mover a la papelera</Button>
            </div>
            {trashConfirm && <div className="grid gap-3">
              <Alert tone="info">Podés recuperar el proyecto desde la papelera.</Alert>
              <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => setTrashConfirm(false)} disabled={busy}>Volver</Button><Button variant="destructive" onClick={() => void projectAction("trash")} disabled={busy}>Confirmar traslado</Button></div>
            </div>}
          </DialogContent>
        </Dialog>
      </div>
    </header>
    {tracked && <JobMonitor key={tracked} id={tracked} onTerminal={onTerminal} />}
    {error && <Alert>{error}</Alert>}
    {notice && <Alert tone="success">{notice}</Alert>}
    <Tabs.Root value={tab} className="min-w-0" onValueChange={(value) => {
      setNotice("");
      setError("");
      const url = new URL(window.location.href);
      if (value === "material") url.searchParams.delete("tab");
      else url.searchParams.set("tab", value);
      window.history.pushState(null, "", url);
    }}>
      <div className="editor-tabs mb-5 rounded-lg border bg-card">
        <Tabs.List aria-label="Etapas del editor" className="flex w-max min-w-full items-center gap-1 p-1">
          {tabs.map(({ id, label, icon: Icon }) => <Tabs.Trigger key={id} value={id} className="flex min-h-11 min-w-fit flex-1 items-center justify-center gap-1.5 rounded-md px-2 text-sm font-bold whitespace-nowrap text-muted-foreground hover:bg-muted data-[state=active]:bg-accent data-[state=active]:text-accent-foreground sm:px-4">
            <Icon className="hidden size-4 sm:block" />{label}
          </Tabs.Trigger>)}
        </Tabs.List>
      </div>
      <div className="studio-grid items-start">
        <div className="min-w-0">
          <div className="mb-3 flex justify-end"><GenerateDialog key={activeTab.stage} endpoint={endpoint} disabled={busy} target={activeTab.stage} onGenerate={(data) => run("generar", data)} /></div>
          <Tabs.Content value="material" className="grid min-w-0 gap-4"><MaterialEditor key={`${step("ingesta").version}-${step("brief").version}`} source={step("ingesta")} brief={step("brief")} actions={actions} /></Tabs.Content>
          <Tabs.Content value="guion" className="grid min-w-0 gap-4"><ScriptEditor key={step("guion").version} step={step("guion")} actions={actions} /></Tabs.Content>
          <Tabs.Content value="voz" className="grid min-w-0 gap-4"><VoiceEditor key={step("voz").version} voice={step("voz")} revision={step("revision_audio")} actions={actions} /></Tabs.Content>
          <Tabs.Content value="imagenes" className="grid min-w-0 gap-4"><ImagesEditor key={step("assets").version} assets={step("assets")} actions={actions} refreshKey={visualRevision} /></Tabs.Content>
          <Tabs.Content value="montaje" className="grid min-w-0 gap-4"><MontageEditor key={`${step("callouts").version}-${step("render").version}-${detail.video.vista}`} video={detail.video} graphics={step("callouts")} render={step("render")} actions={actions} /></Tabs.Content>
        </div>
        <aside aria-label="Estado del proyecto" className="grid min-w-0 gap-4">
          <EditorPanel title="Etapas">
            <ul className="divide-y">
              {detail.pasos.map((item) => <li key={item.id} className="py-2.5 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                  <span className="text-sm font-semibold">{stepLabels[item.id] ?? item.id}</span>
                  <Badge className={item.estado === "listo" ? "text-[var(--success)]" : "text-muted-foreground"}>{stateName[item.estado] ?? item.estado}</Badge>
                </div>
                {item.versiones.length > 0 && <details className="mt-1 text-xs text-muted-foreground">
                  <summary>Versión {item.version}</summary>
                  <ul className="mt-1 space-y-1">
                    {[...item.versiones].reverse().map((version) => <li key={version.n} className="flex items-center justify-between gap-2"><span>Versión {version.n}</span>
                      {version.activa ? <span>Activa</span> : <Button type="button" size="sm" variant="ghost" disabled={busy}
                        onClick={() => void save(`pasos/${item.id}/revertir`, { version: version.n }, "Versión restaurada.", "POST")}>Activar</Button>}
                    </li>)}
                  </ul>
                </details>}
              </li>)}
            </ul>
          </EditorPanel>
          <EditorPanel title="Consumo">
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Total</dt><dd className="font-bold">{usd(cost.total_usd)}</dd></div>
              {cost.total_simulado_usd > 0 && <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Simulado</dt><dd>{usd(cost.total_simulado_usd)}</dd></div>}
              {cost.presupuesto_usd !== null && <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Presupuesto</dt><dd>{usd(cost.presupuesto_usd)}</dd></div>}
              {cost.disponible_usd !== null && <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Disponible</dt><dd>{usd(cost.disponible_usd)}</dd></div>}
            </dl>
            <details className="mt-4 border-t pt-3 text-sm">
              <summary className="font-semibold">Editar presupuesto</summary>
              <form className="mt-3 grid gap-3" onSubmit={(event) => {
                event.preventDefault();
                const raw = formText(new FormData(event.currentTarget), "usd");
                void save("coste/presupuesto", { presupuesto_usd: raw.trim() ? Number(raw) : null }, "Presupuesto guardado.");
              }}>
                <Field><FieldLabel htmlFor="project-budget">Límite en USD</FieldLabel><Input id="project-budget" name="usd" type="number" min="0" max="999999999" step="0.00000001" defaultValue={cost.presupuesto_usd ?? ""} />
                  <p className="text-xs text-muted-foreground">Dejalo vacío para quitar el límite.</p></Field>
                <div><SaveButton busy={busy}>Guardar presupuesto</SaveButton></div>
              </form>
            </details>
          </EditorPanel>
        </aside>
      </div>
    </Tabs.Root>
  </div>;
}
