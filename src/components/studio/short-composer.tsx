"use client";
import { useEffect, useState, type FormEvent } from "react";
import { ArrowUpRight, LockKeyhole, Sparkles } from "lucide-react";
import { motion } from "framer-motion";
import { z } from "zod";
import { ideaResponse } from "@/schemas/story-review.schema";
import { STORY_SECONDS } from "@/constants/story.constant";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { Spinner } from "@/components/ui/feedback";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { ShortProfile } from "@/interfaces/short.interface";
import type { CodexModel, GenerationChoice } from "@/interfaces/connection.interface";
import { apiMessage, mutateApi, readApi } from "./api";

const openRouterVoices = z.object({ voces: z.array(z.object({ id: z.string(), nombre: z.string(), grupo: z.enum(["Femeninas", "Masculinas", "Otras"]) })) });
type VoiceChoice = { modo: "automatica" | "manual"; proveedor: "openrouter"; modelo?: "elevenlabs/eleven-v4-turbo" | "elevenlabs/eleven-v4"; id?: string };
interface ComposerProps {
  busy: boolean; simulated: boolean; ready: boolean; models: CodexModel[]; choice: GenerationChoice | null;
  choose: (choice: GenerationChoice) => void;
  create: (idea: string, duration: ShortProfile["duration"], style: ShortProfile["style"], choice: GenerationChoice, voz?: VoiceChoice) => Promise<boolean>;
}
export function ShortComposer({ busy, create, ready, choice }: ComposerProps) {
  const [suggestion, setSuggestion] = useState("");
  const [suggesting, setSuggesting] = useState(false);
  async function suggestIdea() {
    if (!choice || suggesting) return;
    setSuggesting(true);
    setError("");
    try {
      const result = await mutateApi("POST", "/api/ideas", ideaResponse, { ...choice, anterior: suggestion });
      setSuggestion(result.idea);
      setIdea(result.idea);
      document.getElementById("short-idea")?.focus();
    } catch (failure) {
      setError(apiMessage(failure));
    } finally {
      setSuggesting(false);
    }
  }
  const [idea, setIdea] = useState("");
  const [error, setError] = useState("");
  const [advanced, setAdvanced] = useState(false);
  const [voice, setVoice] = useState<VoiceChoice>({ modo: "automatica", proveedor: "openrouter", modelo: "elevenlabs/eleven-v4-turbo", id: "sarah" });
  const [routerCatalog, setRouterCatalog] = useState<z.output<typeof openRouterVoices>["voces"]>([]);
  const [catalogError, setCatalogError] = useState("");
  const canGenerate = ready && !catalogError;
  useEffect(() => {
    if (!advanced) return;
    const controller = new AbortController();
    void readApi(`/api/voces/openrouter?modelo=${encodeURIComponent(voice.modelo ?? "elevenlabs/eleven-v4-turbo")}`, openRouterVoices, controller.signal).then(result => { setRouterCatalog(result.voces); setCatalogError(""); }).catch(failure => { if (!controller.signal.aborted) setCatalogError(apiMessage(failure)); });
    return () => controller.abort();
  }, [advanced, voice.modelo]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!canGenerate || busy || suggesting || !choice) return;
    if (idea.trim().length < 12) { setError("Contá tu idea en al menos 12 caracteres."); return; }
    if (advanced && !routerCatalog.some(row => row.id === voice.id)) { setError("Elegí una voz disponible para este modelo."); return; }
    setError("");
    if (await create(idea.trim(), STORY_SECONDS, "comic", choice, voice)) { setIdea(""); setVoice({ modo: "automatica", proveedor: "openrouter", modelo: "elevenlabs/eleven-v4-turbo", id: "sarah" }); }
  }
  return <motion.section aria-label="Crear un short" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} className="idea-composer">
    <form onSubmit={event => void submit(event)} aria-busy={busy}>
      <div className="flex items-center justify-between px-5 pt-5 text-xs font-semibold text-accent-foreground sm:px-7"><span className="flex items-center gap-2"><Sparkles className="size-4" />TU PRÓXIMA HISTORIA</span><span>9:16 · 35–45 s</span></div>
      <div className="px-5 pt-3 sm:px-7">
        <Button type="button" variant="outline" disabled={!canGenerate || busy || !choice || suggesting || Boolean(idea.trim() && idea !== suggestion)} onClick={() => void suggestIdea()}>{suggesting ? "Pensando…" : "Generar idea"}</Button>
      </div>
      <Field className="gap-0 px-3 pt-3 sm:px-5"><FieldLabel htmlFor="short-idea" className="sr-only">Tu idea</FieldLabel><Textarea id="short-idea" readOnly={suggesting} value={idea} maxLength={4000} disabled={!canGenerate || busy} placeholder="Escribí tu idea. Por ejemplo: dos personas reservaron el mismo turno en una barbería…" className="idea-input min-h-36 resize-none border-0 bg-transparent px-3 py-3 text-lg shadow-none sm:text-xl" onChange={event => { setIdea(event.target.value); setError(""); }} /><FieldError>{error}</FieldError></Field>
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pb-5 sm:px-7"><p className="text-xs text-muted-foreground">{canGenerate ? `Codex dirige · historias 2D animadas · voz OpenRouter · vista previa antes del montaje.` : <span className="flex items-center gap-1"><LockKeyhole className="size-3" />Conectá Codex y OpenRouter para generar.</span>}</p><motion.div whileHover={{ y: -3 }} whileTap={{ scale: .96 }}><Button type="submit" size="lg" disabled={!canGenerate || busy || suggesting || !choice || idea.trim().length < 12} className="generate-short-button rounded-xl">{busy ? <><Spinner />Preparando…</> : <>Generar <ArrowUpRight className="size-4" /></>}</Button></motion.div></div>
      <div className="border-t border-border px-5 py-3 text-xs sm:px-7"><Button type="button" variant="disclosure" size="flush" aria-expanded={advanced} onClick={() => setAdvanced(value => !value)}>Voz · {voice.modelo?.endsWith("turbo") ? "Eleven v4 Turbo" : "Eleven v4"} · {routerCatalog.find(row => row.id === voice.id)?.nombre ?? "Sarah"} {advanced ? "−" : "+"}</Button>{advanced && <div className="mt-3 grid gap-3"><div><label htmlFor="short-voice-model" className="mb-1 block font-medium">Modelo de voz</label><Select value={voice.modelo} onValueChange={value => { setRouterCatalog([]); setCatalogError(""); setVoice({ ...voice, modelo: value as VoiceChoice["modelo"], id: "sarah", modo: "automatica" }); }}><SelectTrigger id="short-voice-model"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="elevenlabs/eleven-v4-turbo">Eleven v4 Turbo</SelectItem><SelectItem value="elevenlabs/eleven-v4">Eleven v4</SelectItem></SelectContent></Select></div><div><label htmlFor="short-router-voice" className="mb-1 block font-medium">Voz</label><Select disabled={!routerCatalog.length} value={voice.id ?? "sarah"} onValueChange={value => setVoice({ ...voice, id: value, modo: "manual" })}><SelectTrigger id="short-router-voice"><SelectValue /></SelectTrigger><SelectContent>{(["Femeninas", "Masculinas", "Otras"] as const).map(group => { const rows = routerCatalog.filter(row => row.grupo === group); return rows.length ? <SelectGroup key={group}><SelectLabel className="block px-3 pt-2 text-xs font-semibold text-muted-foreground">{group}</SelectLabel>{rows.map(row => <SelectItem key={row.id} value={row.id}>{row.nombre}</SelectItem>)}</SelectGroup> : null; })}</SelectContent></Select></div><p className="text-muted-foreground">El modelo admite español; el acento rioplatense se comprueba al escuchar. Las voces sin metadata verificada aparecen en Otras.</p>{!routerCatalog.length && !catalogError && <p role="status">Consultando voces…</p>}{catalogError && <p role="alert">{catalogError}</p>}</div>}</div>
    </form>
  </motion.section>;
}
