"use client";
import { useEffect, useMemo, useState, type FormEvent } from "react";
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
import { animationStyles, localDuration } from "@/constants/animation.constant";
import type { LocalStyle } from "@/types/production.type";
import { defaultVoice, speechModel } from "@/schemas/speech.schema";
import { useComposerEstimate } from "@/hooks/use-composer-estimate";
import type { VoiceChoice } from "@/types/composer.type";
import type { GenerationChoice } from "@/interfaces/connection.interface";
import { apiMessage, mutateApi, readApi } from "./api";

const openRouterVoices = z.object({ voces: z.array(z.object({ id: z.string(), nombre: z.string(), grupo: z.enum(["Femeninas", "Masculinas", "Otras"]) })) });
const styleNames: Record<LocalStyle, string> = {
  cartoon: "Caricatura", despiece: "Despiece", lowpoly: "Polígonos", mapas: "Mapas",
  minecraft: "Bloques", minimal: "Minimalista", "render-3d": "Render 3D", tecnico: "Técnico", vectorial: "Vectorial",
};
interface ComposerProps {
  busy: boolean; loading: boolean; ready: boolean; choice: GenerationChoice | null;
  create: (idea: string, bases: 4 | 6, rates: string[], choice: GenerationChoice, voz: VoiceChoice) => Promise<boolean>;
}
export function ShortComposer({ busy, loading, create, ready, choice }: ComposerProps) {
  const [premium, setPremium] = useState(false);
  const [style, setStyle] = useState<LocalStyle>("cartoon");
  const [bases, setBases] = useState<4 | 6>(6);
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
  const [routerCatalog, setRouterCatalog] = useState<{ id: string; nombre: string; grupo: string }[]>([]);
  const [catalogError, setCatalogError] = useState("");
  const model = voice.modelo ?? defaultVoice.modelo_openrouter;
  const target = useMemo(() => {
    if (premium) return { modalidad: "premium", bases, modelo: model } as const;
    return { modalidad: "local", estilo: style, modelo: model } as const;
  }, [premium, bases, model, style]);
  const { current, retry } = useComposerEstimate(target, ready);
  const quote = current?.quote;
  const canGenerate = ready && premium && quote?.disponible && quote.total && (!advanced || !catalogError);
  useEffect(() => {
    if (!advanced) return;
    const controller = new AbortController();
    void readApi(`/api/voces/openrouter?modelo=${encodeURIComponent(voice.modelo ?? "elevenlabs/eleven-v4-turbo")}`, openRouterVoices, controller.signal).then(result => { setRouterCatalog(result.voces); setCatalogError(""); }).catch(failure => { if (!controller.signal.aborted) setCatalogError(apiMessage(failure)); });
    return () => controller.abort();
  }, [advanced, voice.modelo]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!canGenerate || !quote || busy || suggesting || !choice) return;
    if (idea.trim().length < 12) { setError("Contá tu idea en al menos 12 caracteres."); return; }
    if (advanced && !routerCatalog.some(row => row.id === voice.id)) { setError("Elegí una voz disponible para este modelo."); return; }
    setError("");
    if (await create(idea.trim(), bases, quote.rates, choice, voice)) { setIdea(""); setVoice({ modo: "automatica", proveedor: "openrouter", modelo: "elevenlabs/eleven-v4-turbo", id: "sarah" }); }
  }
  return <motion.section aria-label="Crear un short" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} className="idea-composer">
    <form onSubmit={event => void submit(event)} aria-busy={busy}>
      <div className="flex items-center justify-between px-5 pt-5 text-xs font-semibold text-accent-foreground sm:px-7"><span className="flex items-center gap-2"><Sparkles className="size-4" />TU PRÓXIMA HISTORIA</span><span>9:16 · {premium ? STORY_SECONDS : localDuration.target} s</span></div>
      <div className="px-5 pt-3 sm:px-7">
        <Button type="button" variant="outline" disabled={!ready || busy || !choice || suggesting || Boolean(idea.trim() && idea !== suggestion)} onClick={() => void suggestIdea()}>{suggesting ? "Pensando…" : "Generar idea"}</Button>
      </div>
      <Field className="gap-0 px-3 pt-3 sm:px-5"><FieldLabel htmlFor="short-idea" className="sr-only">Tu idea</FieldLabel><Textarea id="short-idea" readOnly={suggesting} value={idea} maxLength={4000} disabled={busy} placeholder="Escribí tu idea. Por ejemplo: dos personas reservaron el mismo turno en una barbería…" className="idea-input min-h-28 resize-none border-0 bg-transparent px-3 py-3 text-lg shadow-none sm:text-xl" onChange={event => { setIdea(event.target.value); setError(""); }} /><FieldError>{error}</FieldError></Field>
      <div className="grid gap-4 px-5 pb-5 sm:px-7">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field><FieldLabel htmlFor="production-mode">Modalidad</FieldLabel>
            <Select disabled={busy} value={target.modalidad} onValueChange={mode => setPremium(mode === "premium")}>
              <SelectTrigger id="production-mode"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="local">Local</SelectItem><SelectItem value="premium">Premium</SelectItem></SelectContent>
            </Select>
          </Field>
          <Field><FieldLabel htmlFor="production-style">Estilo</FieldLabel>
            {premium ? <Select key="premium" disabled={busy} value={String(bases)} onValueChange={count => {
              if (count === "4") setBases(4);
              else setBases(6);
            }}>
              <SelectTrigger id="production-style"><SelectValue /></SelectTrigger>
              <SelectContent>{[4, 6].map(count => <SelectItem key={count} value={String(count)}>Caricatura · {count} imágenes</SelectItem>)}</SelectContent>
            </Select> : <Select key="local" disabled={busy} value={style} onValueChange={name => setStyle(z.enum(animationStyles).parse(name))}>
              <SelectTrigger id="production-style"><SelectValue /></SelectTrigger>
              <SelectContent>{animationStyles.map(name => <SelectItem key={name} value={name}>{styleNames[name]}</SelectItem>)}</SelectContent>
            </Select>}
          </Field>
        </div>
        <div role="status" className="grid gap-1 text-sm text-muted-foreground">
          {loading ? "Comprobando conexiones…" : !ready ? <span><LockKeyhole className="inline size-4" /> Conectá Codex y OpenRouter en Configuración.</span> :
            !current ? "Calculando costo…" : <>
              {quote?.total ? <strong className="text-foreground">Estimado{quote.simulado && " simulado"} · USD {Number(quote.total).toFixed(4)}</strong> :
                <div>{current.error || "Falta una tarifa para calcular el costo."}<Button type="button" variant="ghost" onClick={retry}>Volver a cotizar</Button></div>}
              {premium ? "Incluye voz e imágenes. Las escenas se revisan automáticamente antes del montaje." :
                <span>Solo voz. El estilo {styleNames[style]} aún no está habilitado en este equipo. Podés elegir Premium para generar imágenes.</span>}
            </>}
        </div>
        <Button type="submit" size="lg" disabled={!canGenerate || busy || suggesting || !choice || idea.trim().length < 12} className="generate-short-button min-h-11 rounded-xl sm:justify-self-end">
          {busy ? <><Spinner />Preparando…</> : <>Crear video <ArrowUpRight className="size-4" /></>}
        </Button>
      </div>
      <div className="border-t border-border px-5 py-3 text-xs sm:px-7"><Button type="button" variant="disclosure" size="flush" className="min-h-11" aria-expanded={advanced} onClick={() => setAdvanced(value => !value)}>Voz · {routerCatalog.find(row => row.id === voice.id)?.nombre ?? "Sarah"} {advanced ? "−" : "+"}</Button>{advanced && <div className="mt-3 grid gap-3"><div><label htmlFor="short-voice-model" className="mb-1 block font-medium">Modelo de voz</label><Select value={voice.modelo} onValueChange={value => { setRouterCatalog([]); setCatalogError(""); setVoice({ ...voice, modelo: speechModel.parse(value), id: "sarah", modo: "automatica" }); }}><SelectTrigger id="short-voice-model"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="elevenlabs/eleven-v4-turbo">Eleven v4 Turbo</SelectItem><SelectItem value="elevenlabs/eleven-v4">Eleven v4</SelectItem></SelectContent></Select></div><div><label htmlFor="short-router-voice" className="mb-1 block font-medium">Voz</label><Select disabled={!routerCatalog.length} value={voice.id ?? "sarah"} onValueChange={value => setVoice({ ...voice, id: value, modo: "manual" })}><SelectTrigger id="short-router-voice"><SelectValue /></SelectTrigger><SelectContent>{(["Femeninas", "Masculinas", "Otras"] as const).map(group => { const rows = routerCatalog.filter(row => row.grupo === group); return rows.length ? <SelectGroup key={group}><SelectLabel className="block px-3 pt-2 text-xs font-semibold text-muted-foreground">{group}</SelectLabel>{rows.map(row => <SelectItem key={row.id} value={row.id}>{row.nombre}</SelectItem>)}</SelectGroup> : null; })}</SelectContent></Select></div><p className="text-muted-foreground">El modelo admite español; el acento rioplatense se comprueba al escuchar. Las voces sin metadata verificada aparecen en Otras.</p>{!routerCatalog.length && !catalogError && <p role="status">Consultando voces…</p>}{catalogError && <p role="alert">{catalogError}</p>}</div>}</div>
    </form>
  </motion.section>;
}
