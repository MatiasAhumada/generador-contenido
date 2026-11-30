"use client";

import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import Image from "next/image";
import { Clapperboard, Download, ImagePlus, Images, RotateCcw } from "lucide-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Alert, Badge, Empty, Spinner } from "@/components/ui/feedback";
import { apiMessage, displayDate, localMedia, mutateApi, readApi, shortTime, type StudioDetail, type StudioStep } from "./api";
import { EditorPanel, SaveButton, formText, valueText, type EditorActions } from "./editor-fields";

const styleSchema = z.object({ referencias: z.array(localMedia), disponibles: z.array(localMedia), guia: z.string() });
const scenesSchema = z.object({ escenas: z.array(z.object({ id: z.string(), t_in: z.number(), t_out: z.number(), texto: z.string(), direccion: z.string(),
  imagen: localMedia.optional(), cartela: z.object({ titulo: z.string() }).optional() })) });
const uploadedSchema = z.object({ archivos: z.array(z.object({ url: localMedia, nombre: z.string() })) });

async function upload(endpoint: string, files: File[]) {
  const data = new FormData();
  files.forEach((file) => data.append("archivos", file));
  return mutateApi("POST", endpoint, uploadedSchema, data);
}

export function ImagesEditor({ assets, actions }: { assets: StudioStep; actions: EditorActions }) {
  const { endpoint, busy } = actions;
  const [style, setStyle] = useState<z.output<typeof styleSchema>>();
  const [scenes, setScenes] = useState<z.output<typeof scenesSchema>["escenas"]>([]);
  const [error, setError] = useState("");
  const [sceneError, setSceneError] = useState("");
  const [uploading, setUploading] = useState(false);
  const [guide, setGuide] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [uploadResult, setUploadResult] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    void readApi(`${endpoint}/estilo`, styleSchema, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      setStyle(result);
      setGuide(result.guia);
      setSelected(result.referencias);
    }).catch((failure) => { if (!controller.signal.aborted) setError(apiMessage(failure)); });
    return () => controller.abort();
  }, [endpoint]);

  useEffect(() => {
    if (assets.version == null) return;
    const controller = new AbortController();
    void readApi(`${endpoint}/assets/hechos`, scenesSchema, controller.signal).then((result) => {
      if (!controller.signal.aborted) { setScenes(result.escenas); setSceneError(""); }
    }).catch((failure) => { if (!controller.signal.aborted) setSceneError(apiMessage(failure)); });
    return () => controller.abort();
  }, [assets.version, endpoint]);

  async function addFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])];
    event.target.value = "";
    if (!files.length) return;
    setError("");
    setUploadResult("");
    setUploading(true);
    try {
      const result = await upload(`${endpoint}/estilo/referencias`, files);
      setStyle((current) => current && { ...current, disponibles: [...new Set([...current.disponibles, ...result.archivos.map((item) => item.url)])] });
      setUploadResult(result.archivos.length === 1 ? "Referencia cargada." : `${result.archivos.length} referencias cargadas.`);
    } catch (failure) { setError(apiMessage(failure)); }
    finally { setUploading(false); }
  }

  function saveStyle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void actions.save("estilo/seleccion", { guia: guide, referencias: selected }, "Estilo visual guardado.");
  }

  return <>
    <EditorPanel title="Estilo visual" description="Subí imágenes y marcá las que querés usar como referencia.">
      <form onSubmit={saveStyle} className="grid gap-4">
        <Field>
          <FieldLabel htmlFor="visual-files" className="flex items-center gap-2"><ImagePlus className="size-4" />Agregar referencias</FieldLabel>
          <Input id="visual-files" type="file" multiple accept="image/png,image/jpeg,image/webp,image/avif" disabled={busy || uploading || !style} className="h-auto py-2 file:mr-3 file:font-semibold" onChange={(event) => void addFiles(event)} />
          <p className="text-xs text-muted-foreground">PNG, JPEG, WebP o AVIF. Hasta 10 MiB por archivo.</p>
        </Field>
        {uploading && <Alert tone="info"><span className="flex items-center gap-2"><Spinner /> Cargando referencias…</span></Alert>}
        {error && <Alert>{error}</Alert>}
        {uploadResult && <Alert tone="success">{uploadResult}</Alert>}
        {style && style.disponibles.length > 0 && <fieldset className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <legend className="mb-2 text-sm font-semibold">Referencias disponibles</legend>
          {style.disponibles.map((path, index) => <label className="cursor-pointer overflow-hidden rounded-lg border bg-background has-checked:border-ring" key={path}>
            <span className="relative block aspect-4/3"><Image src={path} alt="" fill unoptimized sizes="180px" className="object-cover" /></span>
            <span className="flex items-center gap-2 px-2 py-2 text-xs"><input type="checkbox" className="size-4 accent-primary" checked={selected.includes(path)}
              onChange={(event) => setSelected((current) => event.target.checked ? [...current, path] : current.filter((item) => item !== path))} />Referencia {index + 1}</span>
          </label>)}
        </fieldset>}
        <Field><FieldLabel htmlFor="visual-guide">Guía visual</FieldLabel><Textarea id="visual-guide" maxLength={10000} value={guide} onChange={(event) => setGuide(event.target.value)} disabled={!style} /></Field>
        <div><SaveButton busy={busy || uploading || !style}>Guardar estilo</SaveButton></div>
      </form>
    </EditorPanel>
    <EditorPanel title="Escenas">
      {sceneError && <Alert>{sceneError}</Alert>}
      {scenes.length ? <div className="grid gap-4 sm:grid-cols-2">
        {scenes.map((scene) => <article className="overflow-hidden rounded-lg border bg-background" key={scene.id}>
          <div className="relative grid aspect-video place-items-center bg-muted text-muted-foreground">
            {scene.imagen ? <Image src={scene.imagen} alt={`Imagen de la escena ${scene.id}`} fill unoptimized sizes="(max-width: 639px) 90vw, 350px" className="object-cover" /> : <Images className="size-6" />}
          </div>
          <div className="grid gap-2 p-3">
            <div className="flex items-center justify-between gap-2"><h3 className="text-sm font-extrabold">Escena {scene.id}</h3><Badge className="text-muted-foreground">{shortTime(scene.t_in)} a {shortTime(scene.t_out)}</Badge></div>
            {scene.cartela?.titulo && <p className="font-semibold">{scene.cartela.titulo}</p>}
            <p className="line-clamp-4 break-words text-sm text-muted-foreground">{scene.texto}</p>
            <details className="mt-1 text-sm">
              <summary className="font-semibold">Editar dirección de la escena</summary>
              <form className="mt-2 grid gap-2" onSubmit={(event) => {
                event.preventDefault();
                void actions.save("direccion", { plan: { [scene.id]: formText(new FormData(event.currentTarget), "direccion") } }, "Dirección guardada.");
              }}>
                <Field><FieldLabel htmlFor={`direction-${scene.id}`}>Dirección visual</FieldLabel><Textarea id={`direction-${scene.id}`} name="direccion" maxLength={3000} defaultValue={scene.direccion} /></Field>
                <div className="flex flex-wrap gap-2"><SaveButton busy={busy}>Guardar dirección</SaveButton><Button type="button" size="sm" variant="outline" disabled={busy}
                  onClick={() => void actions.run("pasos/assets/ejecutar", { unidades: [scene.id] })}><RotateCcw data-icon="inline-start" />Regenerar escena</Button></div>
              </form>
            </details>
          </div>
        </article>)}
      </div> : !sceneError && <Empty icon={<Images />} title="Escenas pendientes" hint="Generá las imágenes para revisar los planos de tu video." />}
    </EditorPanel>
  </>;
}

const soundSchema = z.object({ activo: z.boolean(), musica: localMedia.nullish(), volumen: z.number() });

export function MontageEditor({ video, graphics, render, actions }: { video: StudioDetail["video"]; graphics: StudioStep; render: StudioStep; actions: EditorActions }) {
  const { endpoint, busy } = actions;
  const [sound, setSound] = useState<z.output<typeof soundSchema>>();
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState(false);
  const [soundSaved, setSoundSaved] = useState(false);
  const [videoError, setVideoError] = useState(false);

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

  return <>
    <EditorPanel title="Video final" description={video.vence ? `Disponible hasta el ${displayDate(video.vence)}.` : undefined}>
      {video.vista && !videoError ? <div className="grid gap-3">
        {render.estado === "obsoleto" && <Alert tone="info">Esta exportación corresponde a una versión anterior del proyecto.</Alert>}
        <video controls playsInline preload="metadata" className="max-h-120 w-full rounded-lg bg-black" src={video.vista} onError={() => setVideoError(true)} aria-label="Previsualización del video final" />
        {video.descarga && <div><Button asChild><a href={video.descarga} download><Download data-icon="inline-start" />Descargar MP4</a></Button></div>}
      </div> : <Empty icon={<Clapperboard />} title={video.estado === "vencido" ? "La exportación venció" : videoError ? "El video no se pudo cargar" : "El video está pendiente"}
        hint={videoError || video.estado === "vencido" ? "Volvé a generar el montaje para descargar una nueva copia." : "Generá el video para previsualizar y descargar el MP4."} />}
    </EditorPanel>
    <EditorPanel title="Subtítulos y transiciones">
      <form className="grid gap-4" onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        void actions.save("callouts/plan", { subtitulos: form.get("subtitulos") === "on", subtitulo_tam: Number(form.get("tamano")), transicion: formText(form, "transicion") }, "Composición guardada.");
      }}>
        <label className="flex items-center gap-2 text-sm"><input name="subtitulos" type="checkbox" className="size-4 accent-primary" defaultChecked={graphics.params.subtitulos !== false} /> Mostrar subtítulos</label>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field><FieldLabel htmlFor="caption-size">Tamaño de subtítulos</FieldLabel><Input id="caption-size" name="tamano" type="number" min={14} max={100} defaultValue={Number(graphics.params.subtitulo_tam ?? 34)} required /></Field>
          <Field><FieldLabel htmlFor="transition">Transición</FieldLabel><NativeSelect id="transition" name="transicion" defaultValue={valueText(graphics.params.transicion, "corte")}>
            <option value="corte">Corte</option><option value="fundido">Fundido</option><option value="negro">Fundido a negro</option>
          </NativeSelect></Field>
        </div>
        <div><SaveButton busy={busy}>Guardar composición</SaveButton></div>
      </form>
    </EditorPanel>
    <EditorPanel title="Banda sonora">
      {error && <Alert>{error}</Alert>}
      {sound ? <form className="grid gap-3" onSubmit={(event) => {
        event.preventDefault();
        void actions.save("sonido", sound, "Sonido guardado.").then(setSoundSaved);
      }}>
        <label className="flex items-center gap-2 text-sm"><input className="size-4 accent-primary" type="checkbox" checked={sound.activo} onChange={(event) => setSound({ ...sound, activo: event.target.checked })} /> Incluir música y efectos</label>
        <Field><FieldLabel htmlFor="sound-file">Música de fondo</FieldLabel><Input id="sound-file" type="file" accept=".mp3,.wav,.m4a,.ogg,.flac" disabled={busy || uploading} className="h-auto py-2 file:mr-3 file:font-semibold" onChange={(event) => void addAudio(event)} /></Field>
        {uploading && <Alert tone="info">Cargando audio…</Alert>}
        {sound.musica && <div className="flex flex-wrap items-center gap-2"><audio controls className="w-full" preload="metadata" src={sound.musica} aria-label="Música de fondo" />
          <Button type="button" variant="ghost" size="sm" onClick={() => { setSound({ ...sound, musica: null }); setSoundSaved(false); }}>Quitar música</Button></div>}
        <Field><FieldLabel htmlFor="sound-volume">Volumen de música ({Math.round(sound.volumen * 100)}%)</FieldLabel>
          <input id="sound-volume" type="range" min={0} max={1} step={0.01} className="accent-primary" value={sound.volumen} onChange={(event) => setSound({ ...sound, volumen: Number(event.target.value) })} /></Field>
        <div className="flex flex-wrap items-center gap-3"><SaveButton busy={busy || uploading}>Guardar sonido</SaveButton>{soundSaved && <span className="text-sm text-muted-foreground" role="status">Banda sonora guardada.</span>}</div>
      </form> : !error && <Spinner />}
    </EditorPanel>
  </>;
}
