"use client";

import { ArrowUpRight, BookOpen, FileText } from "lucide-react";
import type { ShortPlan } from "@/interfaces/short.interface";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Alert } from "@/components/ui/feedback";
import { publishedReview } from "@/schemas/story-review.schema";
import { SHORT_SCENE_SECONDS } from "@/constants/shorts.constant";

export function ShortDocuments({ plan, narration, review }: { plan: ShortPlan; narration?: string; review?: unknown }) {
  const revision = publishedReview.safeParse(review).data;
  function label(id: string, index: number) {
    if (!revision) return String(index * SHORT_SCENE_SECONDS).padStart(2, "0") + "s";
    if (revision.gancho === id) return "Gancho";
    if (revision.giro === id) return "Giro";
    if (revision.cierre === id) return "Cierre";
    if (index < plan.bloques.findIndex(block => block.id === revision.giro)) return "Desarrollo";
    return "Desenlace";
  }
  return <Tabs defaultValue="guion" className="min-w-0"><TabsList aria-label="Documentos del short" className="grid-cols-3"><TabsTrigger value="guion"><FileText />Guion</TabsTrigger><TabsTrigger value="fuentes"><BookOpen />Fuentes</TabsTrigger><TabsTrigger value="publicar"><ArrowUpRight />Publicar</TabsTrigger></TabsList>
    <TabsContent value="guion"><div className="mt-5 flex flex-col gap-5">{narration && <audio aria-label="Escuchar narración del short" controls preload="metadata" src={narration} className="w-full" />}{plan.bloques.map((block, index) => <div key={block.id} className="flex gap-3"><span className="compact-mono shrink-0 min-w-8 text-xs text-accent-foreground">{label(block.id, index)}</span><p className="min-w-0 break-words border-l border-border pl-3 text-sm leading-relaxed">{block.texto}</p></div>)}</div></TabsContent>
    <TabsContent value="fuentes"><div className="mt-5 flex flex-col gap-4"><p className="text-sm leading-relaxed">{plan.investigacion.resumen}</p>{plan.investigacion.avisos.map((notice) => <Alert key={notice} tone="info">{notice}</Alert>)}{revision?.tipo === "ficcion" && <Alert tone="info">Ficción · Sin afirmaciones documentales.</Alert>}{plan.investigacion.fuentes.map((source, index) => <a key={source.url} href={source.url} target="_blank" rel="noopener noreferrer" className="rounded-xl border border-border p-4 text-sm transition-colors hover:bg-muted"><span className="flex items-start justify-between gap-3 font-semibold">{source.titulo}<ArrowUpRight className="size-4 shrink-0" /></span><span className="mt-2 block text-xs leading-relaxed text-muted-foreground">{source.aporte}</span>
      {revision?.afirmaciones.filter(claim => claim.fuentes.some(reference => reference.indice === index)).map(claim =>
        <span key={claim.bloque + claim.texto} className="mt-2 block break-words">{claim.bloque} · «{claim.texto}»</span>
      )}
    </a>)}</div></TabsContent>
    <TabsContent value="publicar"><div className="mt-5 flex flex-col gap-4"><h3 className="font-heading font-semibold">{plan.publicacion.titulo}</h3><p className="whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">{plan.publicacion.descripcion}</p><p className="break-words text-sm text-accent-foreground">{plan.publicacion.hashtags.join(" ")}</p><p className="border-t border-border pt-4 text-xs leading-relaxed text-muted-foreground">Música original · {plan.musica.bpm} BPM. Listo para subir a tu canal.</p></div></TabsContent>
  </Tabs>;
}
