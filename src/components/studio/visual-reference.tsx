"use client";

import { useEffect, useId, useState } from "react";
import axios from "axios";
import { z } from "zod";
import { ImagePlus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, Spinner } from "@/components/ui/feedback";
import { visualReference, type VisualReference } from "@/schemas/visual-reference.schema";
import { apiMessage, mutateApi, readApi } from "./api";
import { CharacterPreview } from "./character-preview";

export async function referenceData(file: File) {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 10 * 1024 * 1024) throw new Error("Usá PNG, JPEG o WebP de hasta 10 MB.");
  const bitmap = await createImageBitmap(file);
  try {
    if (Math.min(bitmap.width, bitmap.height) < 64) throw new Error("La imagen necesita al menos 64 × 64 píxeles.");
    const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas"); canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext("2d"); if (!context) throw new Error("No se pudo preparar la imagen.");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL("image/webp", 0.85);
    if (data.length > 1_500_000) throw new Error("La foto es demasiado grande. Elegí una versión más liviana.");
    return data;
  } finally { bitmap.close(); }
}

export function ReferenceInput({ value, onChange, disabled = false, saved, status, onBusyChange }: {
  value?: string; onChange: (value?: string) => void | Promise<void>; disabled?: boolean; saved?: VisualReference | null; status?: string; onBusyChange?: (busy: boolean) => void;
}) {
  const id = useId(); const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  const preview = value ?? (saved ? status : undefined);
  return <section aria-label="Referencia visual" className="grid gap-3 rounded-xl border border-border bg-background/50 p-4">
    <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-sm font-semibold">Referencia visual <span className="font-normal text-muted-foreground">· opcional</span></h3><p className="text-xs text-muted-foreground">Una foto para orientar identidad, objetos, entorno y estilo.</p></div>
      <label htmlFor={id} className={`inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm ${disabled || busy ? "pointer-events-none opacity-50" : "hover:bg-accent"}`}><ImagePlus className="size-4" />{preview ? "Reemplazar foto" : "Agregar foto"}</label>
      <input id={id} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" disabled={disabled || busy} aria-label="Imagen de referencia" onChange={async (event) => {
        const file = event.target.files?.[0]; event.target.value = ""; if (!file) return;
        setBusy(true); onBusyChange?.(true); setError("");
        try { await onChange(await referenceData(file)); } catch (failure) { setError(failure instanceof Error ? failure.message : "No se pudo cargar la foto."); }
        finally { setBusy(false); onBusyChange?.(false); }
      }} />
    </div>
    {preview && <div className="flex items-start gap-3"><div className="size-24 shrink-0 overflow-hidden rounded-lg border" style={{ backgroundImage: `url(${JSON.stringify(preview)})`, backgroundSize: "cover", backgroundPosition: "center" }} role="img" aria-label="Vista previa de la referencia" /><div className="grid gap-2 text-xs"><p role="status">{busy ? "Preparando foto…" : saved ? ({ pendiente: "Se analizará con Codex al generar.", analizando: "Codex está analizando la foto…", lista: saved.simulado ? "Ficha visual simulada lista." : "Ficha visual analizada y guardada.", error: "El análisis no pudo completarse." })[saved.estado] : "Foto preparada. Se analizará al generar el short."}</p>{saved?.motivo && <Alert>{saved.motivo}</Alert>}<Button type="button" variant="outline" size="sm" disabled={disabled || busy} onClick={async () => { setError(""); try { await onChange(undefined); } catch (failure) { setError(apiMessage(failure)); } }}><Trash2 className="size-3" />{saved?.estado === "error" || saved?.motivo ? "Seguir sin referencia" : "Quitar foto"}</Button></div></div>}
    {(preview || saved) && <p className="text-xs text-muted-foreground">Al generar, la imagen se envía a tu sesión Codex para analizarla y a OpenRouter para crear fotogramas. Se guarda en privado, sin URL pública ni metadatos de ubicación. La voz no se comparte.</p>}
    {busy && <p className="flex items-center gap-2 text-xs"><Spinner />Preparando imagen…</p>}{error && <Alert>{error}</Alert>}
  </section>;
}

const responseSchema = z.object({ referencia: visualReference.nullable() });
export function ReferenceEditor({ endpoint, busy, refresh }: { endpoint: string; busy: boolean; refresh: () => void }) {
  const [reference, setReference] = useState<VisualReference | null>(); const [error, setError] = useState(""); const [saving, setSaving] = useState(false);
  useEffect(() => {
    const controller = new AbortController(); let pending = false;
    const load = () => { if (pending || controller.signal.aborted) return; pending = true; void readApi(`${endpoint}/referencia`, responseSchema, controller.signal).then((data) => { setReference(data.referencia); setError(""); }).catch((failure: unknown) => { if (!controller.signal.aborted) setError(apiMessage(failure)); if (axios.isAxiosError(failure) && failure.response?.status === 401) controller.abort(); }).finally(() => { pending = false; }); };
    load(); const timer = window.setInterval(load, 4000); return () => { controller.abort(); window.clearInterval(timer); };
  }, [endpoint]);
  return <div className="my-5 grid gap-2">{error && <Alert>{error}</Alert>}{reference !== undefined && <ReferenceInput saved={reference} status={reference ? `/a/${encodeURIComponent(endpoint.split("/").pop() ?? "")}/${reference.path}` : undefined} disabled={busy || saving} onChange={async (image) => {
    setSaving(true); setError("");
    try { const saved = await mutateApi("PUT", `${endpoint}/referencia`, responseSchema, image ? { imagen: image } : null); setReference(saved.referencia); refresh(); }
    finally { setSaving(false); }
  }} />}{reference && <div className="flex flex-wrap gap-2">{reference.estado !== "lista" && <Button type="button" variant="outline" disabled={busy || saving} onClick={async () => {
    setSaving(true); setError(""); try { setReference((await mutateApi("POST", `${endpoint}/referencia/analizar`, responseSchema, {})).referencia); } catch (failure) { setError(apiMessage(failure)); } finally { setSaving(false); }
  }}>{saving ? <Spinner /> : null}Analizar referencia</Button>}<CharacterPreview endpoint={endpoint} ready={reference.estado === "lista"} disabled={busy || saving} /></div>}{reference?.ficha && <details className="text-xs"><summary className="cursor-pointer font-semibold">Ficha visual guardada</summary><p className="mt-2">{reference.ficha.principal} · {reference.ficha.rasgos} · {reference.ficha.entorno}</p><p>{reference.ficha.mantener.join(" · ")}</p></details>}</div>;
}
