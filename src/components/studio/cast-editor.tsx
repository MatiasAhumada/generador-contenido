"use client";
import { useEffect, useState } from "react";
import { z } from "zod";
import { castAssignments, castSchema } from "@/schemas/cast.schema";
import { visualReference } from "@/schemas/visual-reference.schema";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Alert, Spinner } from "@/components/ui/feedback";
import { apiMessage, jobSchema, localMedia, mutateApi, queuedSchema, readApi } from "./api";
import { ReferenceInput } from "./visual-reference";
const response = z.object({ elenco: castSchema, motivo: z.string().nullable().optional(), reparto: castAssignments.nullable().optional() });
export function CastEditor({ endpoint, busy, refresh }: { endpoint: string; busy: boolean; refresh: () => void }) {
  const [cast, setCast] = useState<z.output<typeof castSchema>>([]); const [name, setName] = useState(""); const [role, setRole] = useState("");
  const [pending, setPending] = useState(false); const [error, setError] = useState(""); const [reason, setReason] = useState<string | null>();
  const [action, setAction] = useState(""); const [actors, setActors] = useState<string[]>();
  const [scene, setScene] = useState("S001"); const [job, setJob] = useState<string>(); const [image, setImage] = useState<string>();
  const [cost, setCost] = useState<{ estimated: string | null; actual: string | null }>();
  const [assignments, setAssignments] = useState<z.output<typeof castAssignments>>([]); const [simulated, setSimulated] = useState(false);
  const selectedActors = actors ?? cast.map(member => member.id);
  const proposedAction = `${cast.filter(member => selectedActors.includes(member.id)).map(member => member.nombre).join(" y ")} observan un objeto de trabajo; uno lo señala y el otro reacciona. Plano conjunto vertical.`;
  const locked = busy || pending || Boolean(job);
  async function load() { const result = await readApi(`${endpoint}/elenco`, response); setCast(result.elenco); setReason(result.motivo); setAssignments(result.reparto ?? []); }
  async function act(work: () => Promise<void>) { setPending(true); setError(""); try { await work(); await load(); refresh(); } catch (failure) { setError(apiMessage(failure)); } finally { setPending(false); } }
  useEffect(() => { const controller = new AbortController(); void readApi(`${endpoint}/elenco`, response, controller.signal).then(result => { setCast(result.elenco); setReason(result.motivo); setAssignments(result.reparto ?? []); }).catch(failure => { if (!controller.signal.aborted) setError(apiMessage(failure)); }); return () => controller.abort(); }, [endpoint, busy]);
  useEffect(() => {
    if (!job) return; const controller = new AbortController(); let timer: ReturnType<typeof setTimeout>; const began = Date.now();
    const poll = async () => {
      try {
        const result = await readApi(`/api/trabajos/${job}`, jobSchema, controller.signal);
        if (result.estado_interno === "succeeded") {
          const url = localMedia.parse(result.resultado?.imagen); setImage(url); setSimulated(result.simulado); setCost({ estimated: typeof result.resultado?.costo_estimado_usd === "string" ? result.resultado.costo_estimado_usd : null, actual: typeof result.resultado?.costo_real_usd === "string" ? result.resultado.costo_real_usd : null });
          const reparto = castAssignments.safeParse(result.resultado?.reparto); if (reparto.success) setAssignments(reparto.data);
          setJob(undefined); refresh(); return;
        }
        if (["failed", "cancelled", "review"].includes(result.estado_interno)) {
          setError(`Fotograma · Imágenes: ${result.mensaje}`); setJob(undefined); const details = await readApi(`${endpoint}/elenco`, response, controller.signal); setReason(details.motivo); return;
        }
        if (Date.now() - began > 300_000) { setError("El trabajo sigue en curso. Consultá Trabajos; no se repite el envío ni el cobro al volver a abrir."); setJob(undefined); return; }
        timer = setTimeout(() => void poll(), 1200);
      } catch (failure) { if (!controller.signal.aborted) { setError(apiMessage(failure)); setJob(undefined); } }
    };
    void poll(); return () => { controller.abort(); clearTimeout(timer); };
  }, [job, endpoint, refresh]);
  return <section aria-label="Elenco de referencia" className="my-5 grid gap-3 rounded-xl border p-4"><h2 className="font-semibold">Elenco de referencia</h2><p className="text-xs text-muted-foreground">Codex analiza cada imagen y asigna los personajes por escena. Las referencias reales se envían a OpenRouter en el mismo orden que sus IDs y roles. No se sustituye el elenco por un muñeco genérico. El video completo usa Híbrido automático; el fotograma se prueba por separado.</p>
    {cast.map(member => <div key={member.id} className="grid gap-2 rounded-lg border p-3"><strong>{member.nombre} · {member.rol}</strong><code className="text-xs">{member.id}</code><ReferenceInput saved={member.referencia} status={`/a/${encodeURIComponent(endpoint.split("/").pop() ?? "")}/${member.referencia.path}`} disabled={locked} onChange={image => act(async () => {
      await mutateApi(image ? "PUT" : "DELETE", `${endpoint}/elenco`, response, image ? { id: member.id, nombre: member.nombre, rol: member.rol, imagen: image } : { id: member.id }); setImage(undefined);
    })} /><Button type="button" variant="outline" disabled={locked || member.referencia.estado === "lista"} onClick={() => void act(async () => { await mutateApi("POST", `${endpoint}/elenco/analizar`, z.object({ referencia: visualReference }), { id: member.id }); })}>Analizar {member.nombre}</Button>{member.referencia.ficha && <details className="text-xs"><summary>Ficha de {member.nombre}</summary><p>{member.referencia.ficha.principal} · {member.referencia.ficha.rasgos} · {member.referencia.ficha.vestuario} · {member.referencia.ficha.estilo}</p></details>}</div>)}
    {cast.length < 6 && <><label className="grid gap-1 text-sm">Nombre del personaje<Input value={name} maxLength={80} disabled={locked} onChange={event => setName(event.target.value)} /></label><label className="grid gap-1 text-sm">Rol en la historia<Input value={role} maxLength={240} disabled={locked} onChange={event => setRole(event.target.value)} /></label><ReferenceInput disabled={locked || !name.trim() || !role.trim()} onChange={image => act(async () => { if (!image) return; await mutateApi("PUT", `${endpoint}/elenco`, response, { nombre: name, rol: role, imagen: image }); setName(""); setRole(""); setImage(undefined); })} /></>}
    {cast.length > 0 && <div className="grid gap-3 border-t pt-3"><label className="grid gap-1 text-sm">Fotograma de escena<select aria-label="Fotograma de escena" className="min-h-10 rounded-lg border bg-background p-2" value={scene} disabled={locked} onChange={e => { setScene(e.target.value); setImage(undefined); }}>{Array.from({ length: 6 }, (_, i) => `S00${i + 1}`).map(id => <option key={id} value={id}>{id}</option>)}</select></label><label className="grid gap-1 text-sm">Acción del fotograma<Textarea aria-label="Acción del fotograma" value={action} placeholder={proposedAction} maxLength={2000} disabled={locked} onChange={event => { setAction(event.target.value); setImage(undefined); }} /></label><fieldset className="grid gap-2 text-sm"><legend>Actores en el fotograma</legend>{cast.map(member => <label key={member.id} className="flex gap-2"><input type="checkbox" checked={selectedActors.includes(member.id)} disabled={locked} onChange={event => { setActors(event.target.checked ? [...selectedActors, member.id] : selectedActors.filter(id => id !== member.id)); setImage(undefined); }} />{member.nombre} · {member.rol}</label>)}</fieldset><p className="text-xs text-muted-foreground">Prueba independiente: usa las imágenes reales de los actores elegidos y esta acción. No necesita un guion válido ni genera voz, clips o montaje. Sin tope fijo de costo.</p><Button type="button" variant="outline" disabled={locked || !selectedActors.length} onClick={() => void act(async () => { setImage(undefined); const queued = await mutateApi("POST", `${endpoint}/elenco/fotograma`, queuedSchema, { escena: scene, accion: action.trim() || proposedAction, personajes: selectedActors }, crypto.randomUUID()); setJob(queued.trabajo_id); })}>{job ? <Spinner /> : null}Previsualizar fotograma</Button>{job && <p role="status" className="text-xs">Preparando el fotograma, sin voz ni video…</p>}
      {assignments.length > 0 && <ul className="text-xs">{assignments.map(row => <li key={row.escena}>{row.escena}: {row.personajes.map(id => cast.find(member => member.id === id)?.nombre ?? id).join(", ") || "Sin personajes"}</li>)}</ul>}
      {image && <>{cost && <p className="text-xs">Estimación: {cost.estimated === null ? "No disponible" : `USD ${cost.estimated}`} · Consumo {simulated ? "simulado" : "real"}: {cost.actual === null ? "Pendiente de confirmación" : `USD ${cost.actual}`}</p>}<p className="text-xs">{simulated ? "Proveedor simulado: verifica entradas y roles, no fidelidad visual del modelo real." : "Fotograma generado con las referencias asignadas."}</p><div role="img" aria-label={`Fotograma ${scene}`} className="aspect-[9/16] w-full max-w-64 rounded-lg border bg-contain bg-center bg-no-repeat" style={{ backgroundImage: `url(${JSON.stringify(image)})` }} /></>}
    </div>}{reason && <Alert>{reason}</Alert>}{error && <Alert>{error}</Alert>}
  </section>;
}
