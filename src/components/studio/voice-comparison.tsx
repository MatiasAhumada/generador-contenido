"use client";
import { useState } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Alert, Spinner } from "@/components/ui/feedback";
import { apiMessage, localMedia, mutateApi } from "./api";

const result = z.object({ url: localMedia, duracion: z.number(), estimado_usd: z.number(), simulado: z.boolean() });
const rows = [{ id: "elevenlabs/eleven-v4-turbo", title: "Eleven v4 Turbo" }, { id: "elevenlabs/eleven-v4", title: "Eleven v4" }] as const;
const text = "¿Viste eso? Parecía un error más. Pero había una pista frente a nosotros. La seguimos y, de pronto, todo encajó.";
export function VoiceComparison({ simulated }: { simulated: boolean }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState("");
  const [samples, setSamples] = useState<Record<string, z.output<typeof result>>>({});
  const [error, setError] = useState("");
  async function sample(model: string) {
    if (busy) return;
    setBusy(model); setError("");
    try { const response = await mutateApi("POST", "/api/voces/comparar", result, { modelo: model }); setSamples(current => ({ ...current, [model]: response })); }
    catch (failure) { setError(apiMessage(failure)); }
    finally { setBusy(""); }
  }
  return <section aria-label="Comparar narración" className="rounded-2xl border border-border bg-card p-4"><button type="button" className="w-full text-left text-sm font-semibold" aria-expanded={open} onClick={() => setOpen(value => !value)}>Comparar voces de OpenRouter {open ? "−" : "+"}</button>{open && <div className="mt-3 space-y-3"><p className="text-xs text-muted-foreground">Misma frase en español para ambos modelos. Cartesia sigue disponible al crear un short. Cada muestra real se solicita una sola vez; costo conjunto orientativo máximo USD 0,02.</p><blockquote className="border-l-2 border-primary pl-3 text-sm">{text}</blockquote>{rows.map(row => <div key={row.id} className="rounded-xl border p-3"><div className="flex flex-wrap items-center justify-between gap-3"><span className="text-sm font-medium">{row.title}</span><Button size="sm" variant="outline" disabled={Boolean(busy)} onClick={() => void sample(row.id)}>{busy === row.id && <Spinner />}{samples[row.id] ? "Abrir muestra guardada" : "Generar muestra"}</Button></div>{samples[row.id] && <><audio className="mt-3 w-full" controls src={samples[row.id].url} /><p className="mt-2 text-xs text-muted-foreground">{samples[row.id].simulado ? "Simulada: silencio de prueba" : "Voz real"} · {samples[row.id].duracion.toFixed(1)} s · estimación USD {samples[row.id].estimado_usd.toFixed(4)}; el costo efectivo no viene en esta respuesta.</p></>}</div>)}{simulated && <p className="text-xs">Modo de prueba: no se contacta a OpenRouter.</p>}{error && <Alert>{error}</Alert>}</div>}</section>;
}
