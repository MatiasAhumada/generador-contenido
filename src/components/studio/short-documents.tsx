"use client";

import { ArrowUpRight, BookOpen, FileText } from "lucide-react";
import type { ShortPlan } from "@/interfaces/short.interface";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Alert } from "@/components/ui/feedback";
import { SHORT_SCENE_SECONDS } from "@/constants/shorts.constant";

export function ShortDocuments({ plan, narration }: { plan: ShortPlan; narration?: string }) {
  return <Tabs defaultValue="guion" className="min-w-0"><TabsList aria-label="Documentos del short" className="grid-cols-3"><TabsTrigger value="guion"><FileText />Guion</TabsTrigger><TabsTrigger value="fuentes"><BookOpen />Fuentes</TabsTrigger><TabsTrigger value="publicar"><ArrowUpRight />Publicar</TabsTrigger></TabsList>
    <TabsContent value="guion"><div className="mt-5 flex flex-col gap-5">{narration && <audio aria-label="Escuchar narración del short" controls preload="metadata" src={narration} className="w-full" />}{plan.bloques.map((block, index) => <div key={block.id} className="flex gap-3"><span className="compact-mono min-w-8 text-xs text-accent-foreground">{String(index * SHORT_SCENE_SECONDS).padStart(2, "0")}s</span><p className="border-l border-border pl-3 text-sm leading-relaxed">{block.texto}</p></div>)}</div></TabsContent>
    <TabsContent value="fuentes"><div className="mt-5 flex flex-col gap-4"><p className="text-sm leading-relaxed">{plan.investigacion.resumen}</p>{plan.investigacion.avisos.map((notice) => <Alert key={notice} tone="info">{notice}</Alert>)}{plan.investigacion.fuentes.map((source) => <a key={source.url} href={source.url} target="_blank" rel="noopener noreferrer" className="rounded-xl border border-border p-4 text-sm transition-colors hover:bg-muted"><span className="flex items-start justify-between gap-3 font-semibold">{source.titulo}<ArrowUpRight className="size-4 shrink-0" /></span><span className="mt-2 block text-xs leading-relaxed text-muted-foreground">{source.aporte}</span></a>)}</div></TabsContent>
    <TabsContent value="publicar"><div className="mt-5 flex flex-col gap-4"><h3 className="font-heading font-semibold">{plan.publicacion.titulo}</h3><p className="whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">{plan.publicacion.descripcion}</p><p className="break-words text-sm text-accent-foreground">{plan.publicacion.hashtags.join(" ")}</p><p className="border-t border-border pt-4 text-xs leading-relaxed text-muted-foreground">Música original · {plan.musica.bpm} BPM. Listo para subir a tu canal.</p></div></TabsContent>
  </Tabs>;
}
