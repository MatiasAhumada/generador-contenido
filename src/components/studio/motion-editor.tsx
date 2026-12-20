"use client";

import { useState } from "react";
import { Layers3, Play, Save } from "lucide-react";
import { z } from "zod";
import { motionDraft, motionPlan, motionAction, MOTION_ACTIONS, type MotionPlan } from "@/schemas/motion.schema";
import { Button } from "@/components/ui/button";
import { GenericModal } from "@/components/ui/generic-modal";
import { Input, Textarea } from "@/components/ui/input";
import { Field, FieldLabel } from "@/components/ui/field";
import { Alert, Spinner } from "@/components/ui/feedback";
import { apiMessage, localMedia, mutateApi } from "./api";
import { EditorSelect } from "./editor-controls";

const previewSchema = z.object({ url: localMedia, duracion: z.number(), proveedores: z.literal(false) });
export function MotionEditor({ endpoint, params, count, busy, refresh }: {
  endpoint: string; params: Record<string, unknown>; count: number; busy: boolean; refresh: () => void;
}) {
  const [opened, setOpened] = useState(false);
  const [draft, setDraft] = useState<MotionPlan>(() => motionPlan.safeParse(params.plan_movimiento).data ?? motionDraft(Math.max(1, Math.min(12, count))));
  const [accepted, setAccepted] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [video, setVideo] = useState("");
  const [selected, setSelected] = useState(draft.escenas[0]?.id ?? "S001");
  const locked = busy || pending;
  function update(index: number, patch: object) { setDraft((current) => motionPlan.parse({ ...current, escenas: current.escenas.map((scene, i) => i === index ? { ...scene, ...patch } : scene) })); setAccepted(false); setVideo(""); }
  async function save(requested?: string, automatic = false) {
    let mode = "capas";
    if (params.modo_visual === "hibrido") mode = "hibrido";
    if (requested) mode = requested;
    setError(""); setNotice(""); setPending(true);
    try {
      if (!automatic && mode !== "ilustraciones" && !accepted) throw new Error("Revisá las acciones y marcá la confirmación del plan.");
      await mutateApi("PUT", `${endpoint}/animacion/plan`, z.object({ cambiado: z.boolean() }), { modo: mode, ...(!automatic && { plan: motionPlan.parse(draft) }) });
      setNotice(mode !== "ilustraciones" ? "Plan guardado. Guion y voz se conservan; se actualizan Composición y Montaje." : "Elegiste ilustraciones con movimiento de cámara (legado).");
      return true;
    } catch (failure) { setError(apiMessage(failure)); return false; }
    finally { setPending(false); }
  }
  async function testScene() {
    if (!await save()) return;
    setPending(true);
    try {
      const clip = await mutateApi("POST", `${endpoint}/animacion/prueba`, previewSchema, { escena: selected });
      setVideo(clip.url); setNotice("Prueba local de 5 s, sin voz ni llamadas a proveedores. Revisá la acción antes de montar el video.");
    } catch (failure) { setError(apiMessage(failure)); }
    finally { setPending(false); }
  }
  return <><Button type="button" variant="outline" disabled={busy} onClick={() => setOpened(true)}><Layers3 />Escenas animadas{["capas", "hibrido"].includes(String(params.modo_visual)) && <span className="text-xs text-accent-foreground">2D</span>}</Button>
    <GenericModal open={opened} onOpenChange={(open) => { setOpened(open); if (!open) refresh(); }} title="Escenas animadas" description="Acciones dentro de la escena. Fondo, personaje, objeto y gráficos en capas independientes." className="max-w-3xl">
      <div className="grid min-w-0 gap-5">
        <Alert tone="info">MVP de motion graphics: un personaje y seis acciones reutilizables. Revisá que las acciones cuenten tu historia. No genera actuación libre ni usa imágenes sueltas como animación.</Alert>
        <Button variant="outline" disabled={locked || count !== 6} onClick={() => void save("hibrido", true)}>Activar dirección híbrida automática · mismo short</Button>
        <Field><FieldLabel htmlFor="motion-environment">Escenario consistente</FieldLabel><EditorSelect id="motion-environment" value={draft.entorno} onValueChange={(value) => { setDraft({ ...draft, entorno: z.enum(["local", "estudio"]).parse(value) }); setAccepted(false); setVideo(""); }} options={[{ value: "local", label: "Local cálido" }, { value: "estudio", label: "Espacio de trabajo" }]} disabled={locked} /></Field>
        {draft.escenas.map((scene, index) => <fieldset key={scene.id} className="grid min-w-0 gap-3 rounded-xl border border-border p-4 sm:grid-cols-2"><legend className="px-2 text-sm font-semibold">{scene.id} · {index * 5}–{(index + 1) * 5} s</legend>
          <Field><FieldLabel htmlFor={`action-${scene.id}`}>Acción visible</FieldLabel><EditorSelect id={`action-${scene.id}`} value={scene.accion} onValueChange={(value) => update(index, { accion: motionAction.parse(value) })} options={[...MOTION_ACTIONS]} disabled={locked} /></Field>
          <Field><FieldLabel htmlFor={`beat-${scene.id}`}>Acción en el segundo</FieldLabel><Input id={`beat-${scene.id}`} type="number" min={0.5} max={3.5} step={0.1} value={scene.beat} disabled={locked} onChange={(event) => { const value = Number(event.target.value); if (value >= 0.5 && value <= 3.5) update(index, { beat: value }); }} /></Field>
          <Field><FieldLabel htmlFor={`acting-${scene.id}`}>Intención y pose</FieldLabel><EditorSelect id={`acting-${scene.id}`} value={scene.actuacion} onValueChange={(value) => update(index, { actuacion: value })} options={[{ value: "natural", label: "Natural" }, { value: "sorpresa", label: "Sorpresa" }, { value: "incredulidad", label: "Incredulidad · mirar y reaccionar" }, { value: "alivio", label: "Alivio · soltar y sonreír" }]} disabled={locked} /></Field>
          <Field><FieldLabel htmlFor={`intensity-${scene.id}`}>Intensidad · {scene.intensidad}</FieldLabel><Input id={`intensity-${scene.id}`} type="range" min={0.25} max={1.5} step={0.05} value={scene.intensidad} disabled={locked} onChange={(event) => update(index, { intensidad: Number(event.target.value) })} /></Field>
          <Field><FieldLabel htmlFor={`rhythm-${scene.id}`}>Ritmo de actuación · {scene.ritmo}×</FieldLabel><Input id={`rhythm-${scene.id}`} type="range" min={0.8} max={1.2} step={0.05} value={scene.ritmo} disabled={locked} onChange={(event) => update(index, { ritmo: Number(event.target.value) })} /></Field>
          <Field><FieldLabel htmlFor={`title-${scene.id}`}>Título en pantalla</FieldLabel><Input id={`title-${scene.id}`} maxLength={48} value={scene.titulo} disabled={locked} onChange={(event) => { if (event.target.value.trim()) update(index, { titulo: event.target.value }); }} /></Field>
          <Field><FieldLabel htmlFor={`message-${scene.id}`}>Notificación o respuesta</FieldLabel><Textarea id={`message-${scene.id}`} rows={2} maxLength={100} value={scene.mensaje} disabled={locked} onChange={(event) => update(index, { mensaje: event.target.value })} /></Field>
          {scene.accion === "registro" && <><Field><FieldLabel htmlFor={`before-${scene.id}`}>Estado inicial</FieldLabel><Input id={`before-${scene.id}`} type="number" min={0} max={999} value={scene.antes} disabled={locked} onChange={(event) => update(index, { antes: Math.max(0, Math.min(999, Number(event.target.value))) })} /></Field><Field><FieldLabel htmlFor={`after-${scene.id}`}>Estado final</FieldLabel><Input id={`after-${scene.id}`} type="number" min={0} max={999} value={scene.despues} disabled={locked} onChange={(event) => update(index, { despues: Math.max(0, Math.min(999, Number(event.target.value))) })} /></Field></>}
        </fieldset>)}
        <label className="flex items-start gap-3 text-sm"><input type="checkbox" checked={accepted} disabled={locked} onChange={(event) => setAccepted(event.target.checked)} />Revisé las acciones, los textos y los beats de todas las escenas.</label>
        {error && <Alert>{error}</Alert>}{notice && <Alert tone="info">{notice}</Alert>}
        <div className="flex flex-wrap gap-3"><Button disabled={locked || !accepted} onClick={() => void save()}>{pending ? <Spinner /> : <Save />}Guardar plan por capas</Button><Button variant="ghost" disabled={locked} onClick={() => void save("ilustraciones")}>Usar ilustraciones · legado</Button></div>
        <div className="flex flex-wrap items-end gap-3 border-t border-border pt-4"><Field className="min-w-40"><FieldLabel htmlFor="motion-preview-scene">Escena de prueba</FieldLabel><EditorSelect id="motion-preview-scene" value={selected} onValueChange={setSelected} options={draft.escenas.map((scene) => ({ value: scene.id, label: scene.id }))} disabled={locked} /></Field><Button variant="outline" disabled={locked || !accepted} onClick={() => void testScene()}><Play />Probar 5 segundos</Button></div>
        {video && <video key={video} src={video} controls playsInline preload="metadata" className="mx-auto max-h-[60vh] w-auto max-w-full rounded-xl border border-border" />}
      </div>
    </GenericModal>
  </>;
}
