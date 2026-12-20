"use client";
import { useEffect, useState, type FormEvent } from "react";
import { ArrowUpRight, LockKeyhole, Sparkles } from "lucide-react";
import { motion } from "framer-motion";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { Spinner } from "@/components/ui/feedback";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { ShortProfile } from "@/interfaces/short.interface";
import type { CodexModel, GenerationChoice } from "@/interfaces/connection.interface";
import { apiMessage, readApi } from "./api";

const voices = z.object({ voces: z.array(z.object({ id: z.string(), nombre: z.string(), idioma: z.string(), nativa: z.boolean() })) });
const openRouterVoices = z.object({ voces: z.array(z.object({ id: z.string(), nombre: z.string(), grupo: z.enum(["Femeninas", "Masculinas", "Otras"]) })) });
type VoiceChoice = { modo: "automatica" | "manual"; proveedor: "openrouter" | "cartesia"; modelo?: "elevenlabs/eleven-v4-turbo" | "elevenlabs/eleven-v4"; id?: string };
interface ComposerProps {
  busy: boolean; simulated: boolean; ready: boolean; cartesiaReady: boolean; models: CodexModel[]; choice: GenerationChoice | null;
  choose: (choice: GenerationChoice) => void;
  create: (idea: string, duration: ShortProfile["duration"], style: ShortProfile["style"], choice: GenerationChoice, voz?: VoiceChoice) => Promise<boolean>;
}
export function ShortComposer({ busy, create, ready, cartesiaReady, choice }: ComposerProps) {
  const [idea, setIdea] = useState("");
  const [error, setError] = useState("");
  const [advanced, setAdvanced] = useState(false);
  const [voice, setVoice] = useState<VoiceChoice>({ modo: "automatica", proveedor: "openrouter", modelo: "elevenlabs/eleven-v4-turbo", id: "sarah" });
  const [catalog, setCatalog] = useState<z.output<typeof voices>["voces"]>([]);
  const [routerCatalog, setRouterCatalog] = useState<z.output<typeof openRouterVoices>["voces"]>([]);
  const [catalogError, setCatalogError] = useState("");
  const canGenerate = voice.proveedor === "cartesia" ? cartesiaReady : ready;
  useEffect(() => {
    if (!advanced) return;
    const controller = new AbortController();
    if (voice.proveedor === "cartesia") void readApi("/api/voces", voices, controller.signal).then(result => setCatalog(result.voces.filter(row => z.uuid().safeParse(row.id).success))).catch(failure => { if (!controller.signal.aborted) setCatalogError(apiMessage(failure)); });
    else void readApi(`/api/voces/openrouter?modelo=${encodeURIComponent(voice.modelo ?? "elevenlabs/eleven-v4-turbo")}`, openRouterVoices, controller.signal).then(result => { setRouterCatalog(result.voces); setCatalogError(""); }).catch(failure => { if (!controller.signal.aborted) setCatalogError(apiMessage(failure)); });
    return () => controller.abort();
  }, [advanced, voice.proveedor, voice.modelo]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!canGenerate || busy || !choice) return;
    if (idea.trim().length < 12) { setError("Contá tu idea en al menos 12 caracteres."); return; }
    if (voice.proveedor === "cartesia" && voice.modo === "manual" && !voice.id) { setError("Elegí una voz de Cartesia."); return; }
    if (voice.proveedor === "openrouter" && advanced && !routerCatalog.some(row => row.id === voice.id)) { setError("Elegí una voz disponible para este modelo."); return; }
    setError("");
    if (await create(idea.trim(), 30, "comic", choice, voice)) { setIdea(""); setVoice({ modo: "automatica", proveedor: "openrouter", modelo: "elevenlabs/eleven-v4-turbo", id: "sarah" }); }
  }
  return <motion.section aria-label="Crear un short" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} className="idea-composer">
    <form onSubmit={event => void submit(event)} aria-busy={busy}>
      <div className="flex items-center justify-between px-5 pt-5 text-xs font-semibold text-accent-foreground sm:px-7"><span className="flex items-center gap-2"><Sparkles className="size-4" />TU PRÓXIMA HISTORIA</span><span>9:16</span></div>
      <Field className="gap-0 px-3 pt-3 sm:px-5"><FieldLabel htmlFor="short-idea" className="sr-only">Tu idea</FieldLabel><Textarea id="short-idea" value={idea} maxLength={4000} disabled={!canGenerate || busy} placeholder="Escribí tu idea. Por ejemplo: dos personas reservaron el mismo turno en una barbería…" className="idea-input min-h-36 resize-none border-0 bg-transparent px-3 py-3 text-lg shadow-none sm:text-xl" onChange={event => { setIdea(event.target.value); setError(""); }} /><FieldError>{error}</FieldError></Field>
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pb-5 sm:px-7"><p className="text-xs text-muted-foreground">{canGenerate ? `Codex dirige · historias 2D animadas · voz ${voice.proveedor === "openrouter" ? "OpenRouter" : "Cartesia"} · vista previa antes del montaje.` : <span className="flex items-center gap-1"><LockKeyhole className="size-3" />Conectá Codex y {voice.proveedor === "openrouter" ? "OpenRouter" : "Cartesia"} para generar.</span>}</p><motion.div whileHover={{ y: -3 }} whileTap={{ scale: .96 }}><Button type="submit" size="lg" disabled={!canGenerate || busy || !choice || idea.trim().length < 12} className="generate-short-button rounded-xl">{busy ? <><Spinner />Preparando…</> : <>Generar <ArrowUpRight className="size-4" /></>}</Button></motion.div></div>
      <div className="border-t border-border px-5 py-3 text-xs sm:px-7"><button type="button" className="text-muted-foreground underline-offset-4 hover:underline" aria-expanded={advanced} onClick={() => setAdvanced(value => !value)}>Voz · {voice.proveedor === "openrouter" ? `${voice.modelo?.endsWith("turbo") ? "Eleven v4 Turbo" : "Eleven v4"} · ${routerCatalog.find(row => row.id === voice.id)?.nombre ?? "Sarah"}` : voice.modo === "manual" ? catalog.find(row => row.id === voice.id)?.nombre ?? "Cartesia" : "Micaela"} {advanced ? "−" : "+"}</button>{advanced && <div className="mt-3 grid gap-3"><div><label htmlFor="short-provider" className="mb-1 block font-medium">Proveedor de voz</label><Select value={voice.proveedor} onValueChange={value => setVoice(value === "cartesia" ? { proveedor: "cartesia", modo: "automatica" } : { proveedor: "openrouter", modo: "automatica", modelo: "elevenlabs/eleven-v4-turbo", id: "sarah" })}><SelectTrigger id="short-provider"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="openrouter">OpenRouter · predeterminado</SelectItem><SelectItem value="cartesia">Cartesia · opcional</SelectItem></SelectContent></Select></div>{voice.proveedor === "openrouter" ? <><div><label htmlFor="short-voice-model" className="mb-1 block font-medium">Modelo de voz</label><Select value={voice.modelo} onValueChange={value => { setRouterCatalog([]); setVoice({ ...voice, modelo: value as VoiceChoice["modelo"], id: "sarah", modo: "automatica" }); }}><SelectTrigger id="short-voice-model"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="elevenlabs/eleven-v4-turbo">Eleven v4 Turbo</SelectItem><SelectItem value="elevenlabs/eleven-v4">Eleven v4</SelectItem></SelectContent></Select></div><div><label htmlFor="short-router-voice" className="mb-1 block font-medium">Voz</label><Select value={voice.id ?? "sarah"} onValueChange={value => setVoice({ ...voice, id: value, modo: "manual" })}><SelectTrigger id="short-router-voice"><SelectValue /></SelectTrigger><SelectContent>{(["Femeninas", "Masculinas", "Otras"] as const).map(group => { const rows = routerCatalog.filter(row => row.grupo === group); return rows.length ? <SelectGroup key={group}><SelectLabel className="block px-3 pt-2 text-xs font-semibold text-muted-foreground">{group}</SelectLabel>{rows.map(row => <SelectItem key={row.id} value={row.id}>{row.nombre}</SelectItem>)}</SelectGroup> : null; })}</SelectContent></Select></div><p className="text-muted-foreground">El modelo admite español; el acento rioplatense se comprueba al escuchar. Las voces sin metadata verificada aparecen en Otras.</p></> : <div><label htmlFor="short-voice" className="mb-1 block font-medium">Voz de Cartesia</label><Select value={voice.modo === "manual" ? voice.id ?? "automatica" : "automatica"} onValueChange={value => setVoice(value === "automatica" ? { proveedor: "cartesia", modo: "automatica" } : { proveedor: "cartesia", modo: "manual", id: value })}><SelectTrigger id="short-voice"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="automatica">Micaela</SelectItem>{catalog.map(row => <SelectItem key={row.id} value={row.id}>{row.nombre}</SelectItem>)}</SelectContent></Select></div>}{catalogError && <p role="alert">{catalogError}</p>}</div>}</div>
    </form>
  </motion.section>;
}
