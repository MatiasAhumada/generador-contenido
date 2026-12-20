"use client";
import { useEffect, useState } from "react";
import { z } from "zod";
import { apiMessage, readApi, mutateApi, queuedSchema, localMedia } from "./api";
import { Alert } from "@/components/ui/feedback";
import { Button } from "@/components/ui/button";
import { storyStyle, clipPolicy } from "@/schemas/story-style.schema";
const reportSchema = z.object({ tope_usd: z.string().nullable(), estimado_usd: z.number().nullable(), comprometido_usd: z.number(), real_confirmado_usd: z.number(), pendientes: z.number(), reintentos: z.number(),
  preparacion: z.string().nullable().optional(), bloqueo: z.string().nullable().optional(), fotogramas: z.array(z.object({ escena: z.string(), url: localMedia, estado: z.string(), motivo: z.string().nullable() })).default([]), decisiones: z.array(z.object({ escena: z.string(), modo: z.string(), motivo: z.string() })) });
const styleResponse = z.object({ preset_narrativo: storyStyle, clips: clipPolicy });
export function HybridReport({ project, revision, busy = false, refresh }: { project: string; revision: string | number; busy?: boolean; refresh?: () => void }) {
  const [data, setData] = useState<z.output<typeof reportSchema>>(); const [error, setError] = useState(""); const [pending, setPending] = useState(false); const [notice, setNotice] = useState(""); const [confirmed, setConfirmed] = useState(false);
  const endpoint = `/api/proyectos/${encodeURIComponent(project)}`;
  useEffect(() => {
    const controller = new AbortController(); let loading = false;
    const load = async () => { if (loading || controller.signal.aborted) return; loading = true; try { setData(await readApi(`${endpoint}/hibrido`, reportSchema, controller.signal)); } catch (failure) { if (!controller.signal.aborted) setError(apiMessage(failure)); } finally { loading = false; } };
    void load(); const timer = busy ? setInterval(() => void load(), 2500) : undefined; return () => { controller.abort(); if (timer) clearInterval(timer); };
  }, [endpoint, revision, busy]);
  async function resume(graphics: boolean) {
    setPending(true); setError("");
    try {
      if (graphics) await mutateApi("PUT", `${endpoint}/historia`, styleResponse, { clips: "graficos" });
      else await mutateApi("PUT", `${endpoint}/historia`, styleResponse, { clips: "auto" });
      await mutateApi("POST", `${endpoint}/generar`, queuedSchema, { pasos: ["assets"], modo: "pendientes" }, crypto.randomUUID());
      setNotice(graphics ? "Reanudando con la alternativa de gráficos elegida. No se cambió la voz." : "Reanudando clips pendientes. Los fotogramas confirmados se reutilizan."); refresh?.();
    } catch (failure) { setError(apiMessage(failure)); } finally { setPending(false); }
  }
  return <section className="my-4 grid gap-3 rounded-xl border border-border p-4 text-xs"><h3 className="text-sm font-semibold">Producción híbrida automática</h3><p>OpenRouter sin tope fijo. La estimación puede variar; la voz de Cartesia se contabiliza aparte.</p>{data && <><p>Estimado/comprometido: {data.estimado_usd === null ? "Sin estimación disponible" : `USD ${data.estimado_usd.toFixed(3)}`} · Real confirmado: USD {data.real_confirmado_usd.toFixed(3)}</p>{data.pendientes > 0 && <p>Hay solicitudes con entrega/costo pendientes de confirmación. No se vuelven a enviar automáticamente.</p>}
    {data.fotogramas.length > 0 && <div><p className="mb-2 font-semibold">Fotogramas guardados · {data.fotogramas.length}</p><div className="grid grid-cols-3 gap-2 sm:grid-cols-6">{data.fotogramas.map(frame => <figure key={frame.escena}><div role="img" aria-label={`Fotograma preparado ${frame.escena}`} className="aspect-[9/16] rounded-lg border bg-contain bg-center bg-no-repeat" style={{ backgroundImage: `url(${JSON.stringify(frame.url)})` }} /><figcaption className="mt-1">{frame.escena} · {frame.estado}</figcaption></figure>)}</div></div>}
    {data.bloqueo && <Alert>{data.bloqueo}</Alert>}
    {data.preparacion === "clips_pendientes" && <div className="grid gap-3"><p>Los fotogramas se conservan. Podés reintentar el soporte de video o elegir esta alternativa explícita.</p><Button type="button" variant="outline" disabled={busy || pending} onClick={() => void resume(false)}>Reanudar solo clips pendientes</Button><label className="flex items-start gap-2"><input type="checkbox" checked={confirmed} disabled={busy || pending} onChange={event => setConfirmed(event.target.checked)} /><span>Prefiero gráficos animados sobre los fotogramas guardados. Entiendo que los actores permanecen quietos; no es actuación orgánica.</span></label><Button type="button" variant="outline" disabled={busy || pending || !confirmed} onClick={() => void resume(true)}>Usar fotogramas + gráficos animados</Button></div>}
    <details><summary className="cursor-pointer py-2">Cómo se resolvió cada escena</summary><ul className="grid gap-2">{data.decisiones.map(scene => <li key={scene.escena}>{scene.escena} · {scene.modo}: {scene.motivo}</li>)}</ul></details></>}{notice && <p role="status">{notice}</p>}{error && <Alert>{error}</Alert>}</section>;
}
