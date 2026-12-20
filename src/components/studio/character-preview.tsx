"use client";

import { useState } from "react";
import { z } from "zod";
import { Play } from "lucide-react";
import { defaultCharacterDirection } from "@/schemas/character-preview.schema";
import { Button } from "@/components/ui/button";
import { GenericModal } from "@/components/ui/generic-modal";
import { Alert, Spinner } from "@/components/ui/feedback";
import { apiMessage, localMedia, mutateApi } from "./api";
import { EditorSelect } from "./editor-controls";

const preview = z.object({ url: localMedia, duracion: z.literal(5), proveedores: z.literal(false) });
export function CharacterPreview({ endpoint, ready, disabled }: { endpoint: string; ready: boolean; disabled: boolean }) {
  const [open, setOpen] = useState(false); const [busy, setBusy] = useState(false); const [error, setError] = useState(""); const [video, setVideo] = useState("");
  const [direction, setDirection] = useState(defaultCharacterDirection);
  return <><Button type="button" variant="outline" disabled={disabled} onClick={() => setOpen(true)}><Play className="size-4" />Probar personaje · 5 s</Button>
    <GenericModal open={open} onOpenChange={setOpen} title="Ensayo local de personaje" description="Entrada, frenada, reacción y cambio de pose. Cámara y cuerpo independientes. No modifica el video ni la voz del short." className="max-w-xl">
      <div className="grid gap-4"><p className="text-sm text-muted-foreground">Prototipo 2.5D con silueta y prenda guiadas por la ficha. No reconstruye el rostro ni convierte la foto en un modelo 3D. El render es local, sin OpenRouter ni Cartesia.</p>
        {!ready && <Alert>Analizá la referencia desde Material antes de crear esta prueba.</Alert>}
        <label className="grid gap-2 text-sm">Pose de reacción<EditorSelect id="character-pose" value={direction.pose} options={[{ value: "sorpresa", label: "Sorpresa → asentamiento" }, { value: "alivio", label: "Reacción → alivio" }]} disabled={busy} onValueChange={(value) => { setDirection({ ...direction, pose: z.enum(["sorpresa", "alivio"]).parse(value) }); setVideo(""); }} /></label>
        <label className="grid gap-2 text-sm">Intensidad<input aria-label="Intensidad del personaje" type="range" min="0.5" max="1.3" step="0.1" value={direction.intensidad} disabled={busy} onChange={(event) => { setDirection({ ...direction, intensidad: Number(event.target.value) }); setVideo(""); }} /></label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={direction.camara.desplazamiento !== 0} disabled={busy} onChange={(event) => { setDirection({ ...direction, camara: event.target.checked ? defaultCharacterDirection.camara : { desplazamiento: 0, acercamiento: 1 } }); setVideo(""); }} />Cámara con profundidad independiente</label>
        <Button type="button" disabled={!ready || busy} onClick={async () => {
          setBusy(true); setError("");
          try { setVideo((await mutateApi("POST", `${endpoint}/animacion/personaje`, preview, direction)).url); }
          catch (failure) { setError(apiMessage(failure)); } finally { setBusy(false); }
        }}>{busy ? <><Spinner />Renderizando 5 segundos…</> : <><Play className="size-4" />Crear prueba local</>}</Button>
        {error && <Alert>{error}</Alert>}{video && <video controls playsInline preload="metadata" src={video} className="mx-auto max-h-[52vh] rounded-xl border bg-black" aria-label="Prueba de personaje de cinco segundos" />}
      </div>
    </GenericModal></>;
}
