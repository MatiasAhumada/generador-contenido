"use client";

import { useEffect, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import Image from "next/image";
import { Check, ImagePlus, Images, RotateCcw, Search } from "lucide-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { Alert, Badge, Empty, Spinner } from "@/components/ui/feedback";
import { apiMessage, localMedia, mutateApi, readApi, shortTime, type StudioDetail, type StudioStep } from "./api";
import { EditorPanel, SaveButton, formText, valueText, type EditorActions } from "./editor-fields";
import { EditorCheckbox, EditorDisclosure, EditorFeedback, EditorSelect } from "./editor-controls";
import { Slider } from "@/components/ui/slider";
import { EDITOR_LIMITS, TRANSITION_OPTIONS } from "@/constants/editor.constant";
import { useEditorValidation } from "@/hooks/use-editor-validation";
import { compositionFields } from "@/schemas/editor.schema";
import { VideoDelivery } from "./video-delivery";

const styleSchema = z.object({ referencias: z.array(localMedia), disponibles: z.array(localMedia), guia: z.string() });
const moodboardAxisSchema = z.enum(["cara", "cuerpos", "interior", "exterior", "objeto", "diagrama"]);
type MoodboardAxisClient = "cara" | "cuerpos" | "interior" | "exterior" | "objeto" | "diagrama";
type MoodboardEntryClient = { eje: MoodboardAxisClient; titulo: string; peticion: string | null; url: string };
type MoodboardState = { clave: string; referencias: number; revision: string; guia: string; aprobado: MoodboardEntryClient[];
  propuesto: MoodboardEntryClient[]; faltantes: MoodboardAxisClient[] };
const moodboardSchema = z.object({ clave: z.string(), referencias: z.number(), revision: z.string(), guia: z.string(),
  aprobado: z.array(z.object({ eje: moodboardAxisSchema, titulo: z.string(), peticion: z.string().nullable(), url: localMedia })),
  propuesto: z.array(z.object({ eje: moodboardAxisSchema, titulo: z.string(), peticion: z.string().nullable(), url: localMedia })),
  faltantes: z.array(moodboardAxisSchema) });
const moodboardApprovalSchema = z.object({ clave: z.string(), revision: z.string(), aprobados: z.array(moodboardAxisSchema) });
const moodboardAxes: { id: MoodboardAxisClient; title: string }[] = [
  { id: "cara", title: "Una cara de cerca" }, { id: "cuerpos", title: "Varias personas de cuerpo entero" },
  { id: "interior", title: "Un interior general" }, { id: "exterior", title: "Un exterior general" },
  { id: "objeto", title: "Un objeto de cerca" }, { id: "diagrama", title: "Un diagrama sencillo" },
];
const scenesSchema = z.object({ escenas: z.array(z.object({ id: z.string(), t_in: z.number(), t_out: z.number(), texto: z.string(), direccion: z.string(),
  imagen: localMedia.optional(), cartela: z.object({ titulo: z.string() }).optional() })) });
const uploadedSchema = z.object({ archivos: z.array(z.object({ url: localMedia, nombre: z.string() })) });

async function upload(endpoint: string, files: File[]) {
  const data = new FormData();
  files.forEach((file) => data.append("archivos", file));
  return mutateApi("POST", endpoint, uploadedSchema, data);
}

export function ImagesEditor({ assets, actions, refreshKey }: { assets: StudioStep; actions: EditorActions; refreshKey: number }) {
  const { endpoint, busy } = actions;
  const [style, setStyle] = useState<z.output<typeof styleSchema>>();
  const [scenes, setScenes] = useState<z.output<typeof scenesSchema>["escenas"]>([]);
  const [error, setError] = useState("");
  const [sceneError, setSceneError] = useState("");
  const [scenesLoading, setScenesLoading] = useState(assets.version != null);
  const [styleRetry, setStyleRetry] = useState(0);
  const [sceneRetry, setSceneRetry] = useState(0);
  const [moodboardRetry, setMoodboardRetry] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [guide, setGuide] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [uploadResult, setUploadResult] = useState("");
  const [moodboard, setMoodboard] = useState<MoodboardState>();
  const [moodboardError, setMoodboardError] = useState("");
  const [moodboardNotice, setMoodboardNotice] = useState("");
  const [moodboardAxesSelected, setMoodboardAxesSelected] = useState<MoodboardAxisClient[]>([]);
  const [moodboardRequests, setMoodboardRequests] = useState<Partial<Record<MoodboardAxisClient, string>>>({});
  const [approvingAxis, setApprovingAxis] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    void readApi(`${endpoint}/estilo`, styleSchema, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      setStyle(result);
      setError("");
      setGuide(result.guia);
      setSelected(result.referencias);
    }).catch((failure) => { if (!controller.signal.aborted) setError(apiMessage(failure)); });
    return () => controller.abort();
  }, [endpoint, refreshKey, styleRetry]);

  useEffect(() => {
    const controller = new AbortController();
    void readApi(`${endpoint}/moodboard`, moodboardSchema, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      setMoodboard(result);
      setMoodboardAxesSelected(result.faltantes);
      setMoodboardRequests({});
      setMoodboardError("");
    }).catch((failure) => { if (!controller.signal.aborted) setMoodboardError(apiMessage(failure)); });
    return () => controller.abort();
  }, [endpoint, refreshKey, moodboardRetry]);

  async function approveAxis(axis: MoodboardAxisClient) {
    setApprovingAxis(axis);
    setMoodboardError("");
    setMoodboardNotice("");
    try {
      await mutateApi("POST", `${endpoint}/moodboard/aprobar`, moodboardApprovalSchema, { ejes: [axis] });
      const result = await readApi(`${endpoint}/moodboard`, moodboardSchema);
      setMoodboard(result);
      setMoodboardNotice("Eje aprobado y disponible para proyectos con estas referencias.");
    } catch (failure) { setMoodboardError(apiMessage(failure)); }
    finally { setApprovingAxis(""); }
  }

  useEffect(() => {
    if (assets.version == null) return;
    const controller = new AbortController();
    void readApi(`${endpoint}/assets/hechos`, scenesSchema, controller.signal).then((result) => {
      if (!controller.signal.aborted) { setScenes(result.escenas); setSceneError(""); }
    }).catch((failure) => { if (!controller.signal.aborted) setSceneError(apiMessage(failure)); }).finally(() => { if (!controller.signal.aborted) setScenesLoading(false); });
    return () => controller.abort();
  }, [assets.version, endpoint, sceneRetry]);

  async function addFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])];
    event.target.value = "";
    if (!files.length) return;
    setError("");
    setUploadResult("");
    if (files.some((file) => !["image/png", "image/jpeg", "image/webp", "image/avif"].includes(file.type) || file.size > EDITOR_LIMITS.referenceBytes)) {
      setError("Usá imágenes PNG, JPEG, WebP o AVIF de hasta 10 MiB por archivo.");
      return;
    }
    setUploading(true);
    try {
      const result = await upload(`${endpoint}/estilo/referencias`, files);
      setStyle((current) => current && { ...current, disponibles: [...new Set([...current.disponibles, ...result.archivos.map((item) => item.url)])] });
      setUploadResult(result.archivos.length === 1 ? "Referencia cargada." : `${result.archivos.length} referencias cargadas.`);
    } catch (failure) { setError(apiMessage(failure)); }
    finally { setUploading(false); }
  }

  async function saveStyle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const saved = await actions.save("estilo/seleccion", { guia: guide, referencias: selected }, "Estilo visual guardado.");
    if (saved) setMoodboardRetry((revision) => revision + 1);
  }

  return <div className="editor-section-grid">
    <div className="min-w-0">
    <EditorPanel title="Escenas">
      {scenes.length > 0 && assets.estado === "obsoleto" && <Alert tone="info">Estas escenas corresponden a una versión anterior. Generá la etapa para actualizarlas.</Alert>}
      {sceneError && <Alert>{sceneError}</Alert>}{sceneError && <Button type="button" variant="outline" onClick={() => { setSceneError(""); setScenesLoading(true); setSceneRetry((revision) => revision + 1); }}>Reintentar escenas</Button>}
      {scenesLoading && <p role="status" className="flex items-center gap-2 text-sm"><Spinner />Cargando escenas…</p>}
      {scenes.length ? <div className="grid gap-4 sm:grid-cols-2">
        {scenes.map((scene) => <article className="overflow-hidden rounded-lg border bg-background" key={scene.id}>
          <div className="relative grid aspect-video place-items-center bg-muted text-muted-foreground">
            {scene.imagen ? <Image src={scene.imagen} alt={`Imagen de la escena ${scene.id}`} fill unoptimized sizes="(max-width: 639px) 90vw, 350px" className="object-cover" /> : <Images className="size-6" />}
          </div>
          <div className="grid gap-2 p-3">
            <div className="flex items-center justify-between gap-2"><h3 className="text-sm font-extrabold">Escena {scene.id}</h3><Badge className="text-muted-foreground">{shortTime(scene.t_in)} a {shortTime(scene.t_out)}</Badge></div>
            {scene.cartela?.titulo && <p className="font-semibold">{scene.cartela.titulo}</p>}
            <p className="line-clamp-4 break-words text-sm text-muted-foreground">{scene.texto}</p>
            <EditorDisclosure title={`Editar dirección de la escena ${scene.id}`}>
              <form className="mt-2" onSubmit={(event) => {
                event.preventDefault();
                void actions.save("direccion", { plan: { [scene.id]: formText(new FormData(event.currentTarget), "direccion") } }, "Dirección guardada.");
              }}><FieldGroup>
                <Field><FieldLabel htmlFor={`direction-${scene.id}`}>Dirección visual</FieldLabel><Textarea id={`direction-${scene.id}`} name="direccion" maxLength={3000} defaultValue={scene.direccion} /></Field>
                <EditorFeedback actions={actions} path="direccion" /><div className="flex flex-wrap gap-2"><SaveButton busy={busy} pending={actions.saving === "direccion"}>Guardar dirección</SaveButton><Button type="button" size="sm" variant="outline" disabled={busy}
                  onClick={() => void actions.run("pasos/assets/ejecutar", { unidades: [scene.id] })}><RotateCcw data-icon="inline-start" />Regenerar escena</Button></div>
              </FieldGroup></form>
            </EditorDisclosure>
          </div>
        </article>)}
      </div> : !sceneError && !scenesLoading && <Empty icon={<Images />} title="Escenas pendientes" hint="Generá las imágenes para revisar los planos de tu video." />}
    </EditorPanel>
    </div>
    <div className="flex min-w-0 flex-col gap-6">
    <EditorPanel title="Estilo visual" description="Subí imágenes y marcá las que querés usar como referencia.">
      {!style && !error && <p role="status" className="mb-4 flex items-center gap-2 text-sm text-muted-foreground"><Spinner />Cargando referencias…</p>}
      <form onSubmit={(event) => void saveStyle(event)}><FieldGroup className="gap-6">
        <Field>
          <FieldLabel htmlFor="visual-files" className="flex items-center gap-2"><ImagePlus className="size-4" />Agregar referencias</FieldLabel>
          <Input id="visual-files" type="file" multiple accept="image/png,image/jpeg,image/webp,image/avif" disabled={busy || uploading || !style} className="h-auto py-2 file:mr-3 file:font-semibold" onChange={(event) => void addFiles(event)} />
          <p className="text-xs text-muted-foreground">PNG, JPEG, WebP o AVIF. Hasta 10 MiB por archivo.</p>
        </Field>
        {uploading && <Alert tone="info"><span className="flex items-center gap-2"><Spinner /> Cargando referencias…</span></Alert>}
        {error && <Alert>{error}</Alert>}
        {!style && error && <Button type="button" variant="outline" onClick={() => setStyleRetry((revision) => revision + 1)}>Reintentar referencias</Button>}
        {uploadResult && <Alert tone="success">{uploadResult}</Alert>}
        {style && style.disponibles.length > 0 && <fieldset className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <legend className="mb-2 text-sm font-semibold">Referencias disponibles</legend>
          {style.disponibles.map((path, index) => <div className="cursor-pointer overflow-hidden rounded-lg border border-border bg-background has-[[data-state=checked]]:border-ring" key={path}>
            <span className="relative block aspect-4/3"><Image src={path} alt="" fill unoptimized sizes="180px" className="object-cover" /></span>
            <span className="block px-3"><EditorCheckbox id={`reference-${index}`} checked={selected.includes(path)} disabled={busy || uploading} onCheckedChange={(checked) => setSelected((current) => {
              if (checked) return [...current, path];
              return current.filter((item) => item !== path);
            })}>Referencia {index + 1}</EditorCheckbox></span>
          </div>)}
        </fieldset>}
        <Field><FieldLabel htmlFor="visual-guide">Guía visual</FieldLabel><Textarea id="visual-guide" maxLength={EDITOR_LIMITS.guide} value={guide} onChange={(event) => setGuide(event.target.value)} disabled={busy || uploading || !style} /></Field>
        <EditorFeedback actions={actions} path="estilo/seleccion" /><div><SaveButton busy={busy || uploading || !style} pending={actions.saving === "estilo/seleccion"}>Guardar estilo</SaveButton></div>
      </FieldGroup></form>
    </EditorPanel>
    <EditorDisclosure title="Moodboard compartido">
    <EditorPanel title="Moodboard compartido" description="Generá ejes desde referencias reales. Cada propuesta queda separada hasta que la apruebes; los proyectos del estudio con las mismas referencias reutilizan el banco.">
      {moodboardError && <Alert>{moodboardError}</Alert>}{!moodboard && moodboardError && <Button type="button" variant="outline" onClick={() => setMoodboardRetry((revision) => revision + 1)}>Reintentar moodboard</Button>}{!moodboard && !moodboardError && <p role="status" className="flex items-center gap-2 text-sm"><Spinner />Cargando moodboard…</p>}
      {moodboardNotice && <Alert tone="success">{moodboardNotice}</Alert>}
      {moodboard && <div className="grid gap-4">
        <p className="text-sm text-muted-foreground">{moodboard.referencias} referencias seleccionadas. El moodboard requiere al menos tres y una guía escrita.</p>
        {moodboard.referencias < 3 && <Alert>Elegí al menos tres referencias reales para crear el moodboard.</Alert>}
        <fieldset className="grid gap-3 sm:grid-cols-2">
          <legend className="mb-2 text-sm font-semibold">Ejes para generar o corregir</legend>
          {moodboardAxes.map((axis) => <div className="rounded-md border border-border px-3" key={axis.id}>
            <EditorCheckbox id={`axis-${axis.id}`} checked={moodboardAxesSelected.includes(axis.id)} disabled={busy}
              onCheckedChange={(checked) => {
                if (checked) setMoodboardAxesSelected((current) => {
                  if (current.includes(axis.id)) return current;
                  return [...current, axis.id];
                });
                else setMoodboardAxesSelected((current) => current.filter((item) => item !== axis.id));
              }}>{axis.title}</EditorCheckbox>
          </div>)}
        </fieldset>
        {moodboardAxesSelected.map((axis) => <Field key={axis}>
          <FieldLabel htmlFor={`moodboard-${axis}`}>Corrección para {moodboardAxes.find((item) => item.id === axis)?.title ?? axis}</FieldLabel>
          <Textarea id={`moodboard-${axis}`} maxLength={3000} value={moodboardRequests[axis] ?? ""} placeholder="Opcional: describí qué debe cambiar en este eje."
            onChange={(event) => setMoodboardRequests((current) => ({ ...current, [axis]: event.target.value }))} />
        </Field>)}
        <div><Button type="button" disabled={busy || !moodboardAxesSelected.length || moodboard.referencias < 3 || !guide.trim()} onClick={async () => {
          setMoodboardError("");
          setMoodboardNotice("");
          const saved = await actions.save("estilo/seleccion", { guia: guide, referencias: selected }, "Estilo visual guardado.");
          if (!saved) return;
          await actions.run("moodboard", { guia: guide, referencias: selected, ejes: moodboardAxesSelected, peticiones: moodboardRequests });
        }}><Images data-icon="inline-start" />Generar ejes seleccionados</Button></div>
        {moodboard.aprobado.length > 0 && <div className="grid gap-3">
          <h3 className="text-sm font-semibold">Banco aprobado · {moodboard.clave.slice(0, 12)}</h3>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {moodboard.aprobado.map((entry) => <article className="overflow-hidden rounded-lg border bg-background" key={entry.eje}>
              <div className="relative aspect-4/3"><Image src={entry.url} alt={entry.titulo} fill unoptimized sizes="180px" className="object-cover" /></div>
              <p className="p-2 text-xs font-semibold">{entry.titulo}</p>
            </article>)}
          </div>
        </div>}
        {moodboard.propuesto.length > 0 && <div className="grid gap-3">
          <h3 className="text-sm font-semibold">Propuestas pendientes de revisión</h3>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {moodboard.propuesto.map((entry) => <article className="overflow-hidden rounded-lg border bg-background" key={entry.eje}>
              <div className="relative aspect-4/3"><Image src={entry.url} alt={entry.titulo} fill unoptimized sizes="180px" className="object-cover" /></div>
              <div className="grid gap-2 p-2"><p className="text-xs font-semibold">{entry.titulo}</p>
                {entry.peticion && <p className="text-xs text-muted-foreground">Corrección: {entry.peticion}</p>}
                <Button type="button" size="sm" variant="outline" disabled={busy || approvingAxis !== ""} onClick={() => void approveAxis(entry.eje)}>
                  {approvingAxis === entry.eje ? <Spinner /> : <Check data-icon="inline-start" />}Aprobar eje
                </Button>
              </div>
            </article>)}
          </div>
        </div>}
      </div>}
    </EditorPanel>
    </EditorDisclosure></div>
  </div>;
}

const soundSourceSchema = z.object({ proveedor: z.enum(["jamendo", "freesound"]), id: z.string(), titulo: z.string(), artista: z.string(),
  licencia: z.string(), atribucion: z.string(), origen: z.url(), archivo: z.string() });
const soundSchema = z.object({ activo: z.boolean(), musica: localMedia.nullish(), volumen: z.number(),
  efectos: z.array(z.object({ archivo: localMedia, t: z.number(), volumen: z.number() })), fuentes: z.array(soundSourceSchema) });
const catalogResultSchema = z.object({ proveedor: z.enum(["jamendo", "freesound"]), id: z.string(), titulo: z.string(), artista: z.string(),
  duracion: z.number(), licencia: z.string(), origen: z.url(), previsualizacion: z.url().nullable() });
const catalogResultsSchema = z.object({ proveedor: z.enum(["jamendo", "freesound"]), resultados: z.array(catalogResultSchema) });
const catalogImportSchema = z.object({ archivo: z.string(), url: localMedia, ficha: soundSourceSchema });

export function MontageEditor({ video, graphics, render, actions, mountAction }: { video: StudioDetail["video"]; graphics: StudioStep; render: StudioStep; actions: EditorActions; mountAction: ReactNode }) {
  const { endpoint, busy } = actions;
  const composition = useEditorValidation();
  const [sound, setSound] = useState<z.output<typeof soundSchema>>();
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState(false);
  const [soundSaved, setSoundSaved] = useState(false);
  const [catalogProvider, setCatalogProvider] = useState<"jamendo" | "freesound">("jamendo");
  const [catalogQuery, setCatalogQuery] = useState("");
  const [catalogResults, setCatalogResults] = useState<z.output<typeof catalogResultSchema>[]>([]);
  const [catalogError, setCatalogError] = useState("");
  const [catalogBusy, setCatalogBusy] = useState(false);
  const [effectTime, setEffectTime] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void readApi(`${endpoint}/sonido`, soundSchema, controller.signal).then((result) => {
      if (!controller.signal.aborted) setSound(result);
    }).catch((failure) => { if (!controller.signal.aborted) setError(apiMessage(failure)); });
    return () => controller.abort();
  }, [endpoint]);

  async function addAudio(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError("");
    setSoundSaved(false);
    setUploading(true);
    try {
      const { archivos } = await upload(`${endpoint}/sonido/archivos`, [file]);
      setSound((current) => current && { ...current, musica: archivos[0].url });
    } catch (failure) { setError(apiMessage(failure)); }
    finally { setUploading(false); }
  }

  async function searchCatalog() {
    setCatalogError("");
    setCatalogBusy(true);
    try {
      const query = new URLSearchParams({ proveedor: catalogProvider, consulta: catalogQuery });
      const result = await readApi(`${endpoint}/sonido/catalogo?${query}`, catalogResultsSchema);
      setCatalogResults(result.resultados);
      if (!result.resultados.length) setCatalogError("No se encontraron audios para esa búsqueda.");
    } catch (failure) { setCatalogError(apiMessage(failure)); }
    finally { setCatalogBusy(false); }
  }

  async function importCatalogItem(item: z.output<typeof catalogResultSchema>, target: "musica" | "efecto") {
    if (!sound) return;
    setCatalogError("");
    setCatalogBusy(true);
    try {
      const result = await mutateApi("POST", `${endpoint}/sonido/catalogo/importar`, catalogImportSchema,
        { proveedor: item.proveedor, id: item.id });
      const nextSound = { ...sound,
        fuentes: [...sound.fuentes.filter((source) => source.id !== result.ficha.id || source.proveedor !== result.ficha.proveedor), result.ficha],
      };
      if (target === "musica") nextSound.musica = result.url;
      if (target === "efecto") nextSound.efectos = [...sound.efectos, { archivo: result.url, t: effectTime, volumen: 0.25 }];
      setSound(nextSound);
      setSoundSaved(false);
    } catch (failure) { setCatalogError(apiMessage(failure)); }
    finally { setCatalogBusy(false); }
  }

  return <div className="editor-section-grid">
    <div className="xl:sticky xl:top-24"><VideoDelivery key={`${video.vista}-${video.vence}`} video={video} stale={render.estado === "obsoleto"} mountAction={mountAction} /></div>
    <div className="flex min-w-0 flex-col gap-6"><EditorPanel title="Subtítulos y transiciones" description="Los cambios quedan guardados para la próxima generación del montaje.">
      <form noValidate onChange={composition.clear} onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const fields = composition.validate(compositionFields, { subtitulos: form.get("subtitulos") === "on", subtitulo_tam: Number(form.get("tamano")), transicion: formText(form, "transicion") }, event.currentTarget);
        if (fields) void actions.save("callouts/plan", fields, "Composición guardada.");
      }}><FieldGroup className="gap-6">
        <EditorCheckbox id="captions-enabled" name="subtitulos" defaultChecked={Boolean(graphics.params.subtitulos ?? true)} disabled={busy}>Mostrar subtítulos</EditorCheckbox>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field data-invalid={Boolean(composition.errors.subtitulo_tam)}><FieldLabel htmlFor="caption-size">Tamaño de subtítulos</FieldLabel><Input id="caption-size" name="tamano" type="number" min={14} max={100} defaultValue={Number(graphics.params.subtitulo_tam ?? 34)} disabled={busy} required aria-invalid={Boolean(composition.errors.subtitulo_tam)} aria-describedby="caption-size-error" /><FieldError id="caption-size-error">{composition.errors.subtitulo_tam}</FieldError></Field>
          <Field><FieldLabel htmlFor="transition">Transición</FieldLabel><EditorSelect id="transition" name="transicion" defaultValue={valueText(graphics.params.transicion, "corte")} options={TRANSITION_OPTIONS} disabled={busy} /></Field>
        </div>
        <EditorFeedback actions={actions} path="callouts/plan" /><div><SaveButton busy={busy} pending={actions.saving === "callouts/plan"}>Guardar composición</SaveButton></div>
      </FieldGroup></form>
    </EditorPanel>
    <EditorDisclosure title="Música y efectos"><EditorPanel title="Banda sonora">
      {error && <Alert>{error}</Alert>}
      {sound ? <form onSubmit={(event) => {
        event.preventDefault();
        void actions.save("sonido", sound, "Sonido guardado.").then(setSoundSaved);
      }}><FieldGroup className="gap-6">
        <EditorCheckbox id="sound-enabled" checked={sound.activo} disabled={busy || uploading} onCheckedChange={(checked) => setSound({ ...sound, activo: Boolean(checked) })}>Incluir música y efectos</EditorCheckbox>
        <Field><FieldLabel htmlFor="sound-file">Música de fondo</FieldLabel><Input id="sound-file" type="file" accept=".mp3,.wav,.m4a,.ogg,.flac" disabled={busy || uploading} className="h-auto py-2 file:mr-3 file:font-semibold" onChange={(event) => void addAudio(event)} /></Field>
        {uploading && <Alert tone="info">Cargando audio…</Alert>}
        {sound.musica && <div className="flex flex-wrap items-center gap-2"><audio controls className="w-full" preload="metadata" src={sound.musica} aria-label="Música de fondo" />
          <Button type="button" variant="ghost" size="sm" onClick={() => { setSound({ ...sound, musica: null }); setSoundSaved(false); }}>Quitar música</Button></div>}
        <Field><FieldLabel htmlFor="sound-volume">Volumen de música ({Math.round(sound.volumen * 100)}%)</FieldLabel>
          <Slider id="sound-volume" aria-label="Volumen de música" min={0} max={1} step={0.01} value={[sound.volumen]} disabled={busy || uploading} onValueChange={([volume]) => setSound({ ...sound, volumen: volume })} /></Field>
        <div className="grid gap-3 rounded-lg border p-3">
          <h3 className="text-sm font-semibold">Catálogo de música y efectos</h3>
          <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
            <Field><FieldLabel htmlFor="sound-provider">Catálogo</FieldLabel><EditorSelect id="sound-provider" value={catalogProvider} disabled={busy || catalogBusy} onValueChange={(selection) => { if (selection === "freesound") setCatalogProvider("freesound"); else setCatalogProvider("jamendo"); }} options={[{ value: "jamendo", label: "Jamendo" }, { value: "freesound", label: "Freesound" }]} /></Field>
            <Field><FieldLabel htmlFor="sound-search">Buscar audio</FieldLabel><Input id="sound-search" minLength={2} maxLength={120} value={catalogQuery} onChange={(event) => setCatalogQuery(event.target.value)} /></Field>
            <div className="self-end"><Button type="button" variant="outline" disabled={busy || catalogBusy || catalogQuery.trim().length < 2} onClick={() => void searchCatalog()}>
              <Search data-icon="inline-start" />Buscar
            </Button></div>
          </div>
          {catalogError && <Alert>{catalogError}</Alert>}
          {catalogBusy && <Alert tone="info">Consultando catálogo…</Alert>}
          {catalogResults.map((item) => <div className="grid gap-2 rounded-md border p-3 sm:grid-cols-[1fr_auto_auto] sm:items-center" key={`${item.proveedor}:${item.id}`}>
            <div className="min-w-0"><p className="truncate text-sm font-medium">{item.titulo}</p><p className="text-xs text-muted-foreground">{item.artista} · {item.licencia}</p></div>
            <Button type="button" variant="outline" size="sm" disabled={busy || catalogBusy || uploading} onClick={() => void importCatalogItem(item, "musica")}>Usar como música</Button>
            <Button type="button" variant="outline" size="sm" disabled={busy || catalogBusy || uploading || sound.efectos.length >= 32} onClick={() => void importCatalogItem(item, "efecto")}>Agregar efecto</Button>
          </div>)}
          {sound.fuentes.length > 0 && <div className="grid gap-1 text-xs text-muted-foreground">{sound.fuentes.map((source) => <p key={`${source.proveedor}:${source.id}`}>
            {source.atribucion} · <a className="underline" href={source.origen} target="_blank" rel="noreferrer">Fuente</a>
          </p>)}</div>}
        </div>
        {sound.efectos.length > 0 && <div className="grid gap-3"><h3 className="text-sm font-semibold">Efectos de sonido</h3>
          {sound.efectos.map((effect, index) => <div className="grid gap-2 rounded-md border p-3 sm:grid-cols-[1fr_7rem_7rem_auto] sm:items-center" key={`${effect.archivo}:${index}`}>
            <audio controls preload="metadata" className="w-full" src={effect.archivo} aria-label={`Efecto ${index + 1}`} />
            <Field><FieldLabel htmlFor={`effect-time-${index}`}>Momento (s)</FieldLabel><Input id={`effect-time-${index}`} type="number" min={0} max={7205} step={0.1} value={effect.t} onChange={(event) => setSound({ ...sound, efectos: sound.efectos.map((entry, itemIndex) => itemIndex === index ? { ...entry, t: Number(event.target.value) } : entry) })} /></Field>
            <Field><FieldLabel htmlFor={`effect-volume-${index}`}>Volumen</FieldLabel><Input id={`effect-volume-${index}`} type="number" min={0} max={1} step={0.05} value={effect.volumen} onChange={(event) => setSound({ ...sound, efectos: sound.efectos.map((entry, itemIndex) => itemIndex === index ? { ...entry, volumen: Number(event.target.value) } : entry) })} /></Field>
            <Button type="button" variant="ghost" size="sm" onClick={() => { setSound({ ...sound, efectos: sound.efectos.filter((_, itemIndex) => itemIndex !== index) }); setSoundSaved(false); }}>Quitar</Button>
          </div>)}
          {sound.efectos.length < 32 && <Field><FieldLabel htmlFor="effect-time">Momento del próximo efecto (s)</FieldLabel><Input id="effect-time" type="number" min={0} max={7205} step={0.1} value={effectTime} onChange={(event) => setEffectTime(Number(event.target.value))} /></Field>}
        </div>}
        <EditorFeedback actions={actions} path="sonido" /><div className="flex flex-wrap items-center gap-3"><SaveButton busy={busy || uploading} pending={actions.saving === "sonido"}>Guardar sonido</SaveButton>{soundSaved && <span className="text-sm text-muted-foreground" role="status">Banda sonora guardada.</span>}</div>
      </FieldGroup></form> : !error && <p role="status" className="flex items-center gap-2 text-sm"><Spinner />Cargando sonido…</p>}
    </EditorPanel></EditorDisclosure></div>
  </div>;
}
