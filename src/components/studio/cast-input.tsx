"use client";
import { useState } from "react";
import type { z } from "zod";
import { castUploads } from "@/schemas/cast.schema";
import { Input } from "@/components/ui/input";
import { Alert } from "@/components/ui/feedback";
import { ReferenceInput } from "./visual-reference";
export type CastDraft = z.output<typeof castUploads>;
export function CastInput({ value, onChange, disabled, onBusyChange }: { value: CastDraft; onChange: (value: CastDraft) => void; disabled: boolean; onBusyChange: (busy: boolean) => void }) {
  const [name, setName] = useState(""); const [role, setRole] = useState(""); const [error, setError] = useState("");
  function update(next: CastDraft) { const parsed = castUploads.safeParse(next); if (!parsed.success) { setError(parsed.error.issues[0].message); return; } setError(""); onChange(parsed.data); }
  return <section aria-label="Elenco al crear" className="grid gap-3"><h3 className="text-sm font-semibold">Elenco de referencia · opcional</h3><p className="text-xs text-muted-foreground">Una imagen individual por personaje. Codex asignará quién participa en cada plano. Las imágenes se analizan con Codex y se envían a OpenRouter para crear los fotogramas; se guardan en privado.</p>
    {value.map((member, index) => <div key={index} className="grid gap-2 rounded-lg border p-3"><strong className="text-sm">{member.nombre} · {member.rol}</strong><ReferenceInput value={member.imagen} disabled={disabled} onBusyChange={onBusyChange} onChange={image => update(image ? value.map((row, i) => i === index ? { ...row, imagen: image } : row) : value.filter((_, i) => i !== index))} /></div>)}
    {value.length < 6 && <div className="grid gap-2 rounded-lg border p-3"><label className="grid gap-1 text-sm">Nombre del personaje<Input value={name} maxLength={80} disabled={disabled} onChange={e => setName(e.target.value)} /></label><label className="grid gap-1 text-sm">Rol en la historia<Input value={role} maxLength={240} disabled={disabled} onChange={e => setRole(e.target.value)} /></label><ReferenceInput disabled={disabled || !name.trim() || !role.trim()} onBusyChange={onBusyChange} onChange={image => { if (!image) return; const next = [...value, { nombre: name, rol: role, imagen: image }]; if (castUploads.safeParse(next).success) { update(next); setName(""); setRole(""); } else update(next); }} /></div>}{error && <Alert>{error}</Alert>}
  </section>;
}
