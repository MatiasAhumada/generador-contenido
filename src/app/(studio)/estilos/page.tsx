import Link from "next/link";
import { Layers3 } from "lucide-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge, Empty } from "@/components/ui/feedback";
import { displayDate, idPath, localMedia } from "@/components/studio/api";
import { NewProject } from "@/components/studio/new-project";
import { StudioPageHeader } from "@/components/studio/page-header";
import { StyleArtwork } from "@/components/studio/style-artwork";
import { requirePageSession } from "@/server/services/page-session";
import { listPresets } from "@/server/services/preset.service";
import { presetBlock } from "@/server/domain/preset";

export const metadata = { title: "Estilos" };

export default async function StylesPage() {
  const { studioId } = await requirePageSession("/estilos");
  const catalog = await listPresets(studioId, true);
  const presets = Array.isArray(catalog.presets) ? catalog.presets : [];
  return <div className="flex min-w-0 flex-col gap-8">
    <StudioPageHeader title="Estilos" description="Una identidad para cada historia. Reutilizá la voz, el ritmo y la dirección visual de tu estudio." />
    <p role="status" className="text-sm text-muted-foreground">{presets.length} estilos guardados</p>
    {presets.length ? <div className="grid min-w-0 gap-6 sm:grid-cols-2 xl:grid-cols-3">
      {presets.map((style) => <Card key={style.id} variant="panel" className="min-w-0 gap-6">
        <CardHeader><StyleArtwork key={style.miniatura} src={localMedia.safeParse(style.miniatura).data} label={`Vista del estilo ${style.nombre}`} /><CardTitle><h2 className="break-words text-xl [overflow-wrap:anywhere]">{style.nombre}</h2></CardTitle>{style.nota && <CardDescription className="line-clamp-3 break-words [overflow-wrap:anywhere]">{style.nota}</CardDescription>}</CardHeader>
        <CardContent className="mt-auto flex flex-wrap items-center gap-3"><Badge>{z.string().safeParse(style.idioma).data || "Idioma del proyecto"}</Badge>{z.string().safeParse(presetBlock(style.origen).ritmo).data && <span className="text-xs text-muted-foreground">Ritmo guardado</span>}<p className="w-full text-xs text-muted-foreground">Actualizado el {displayDate(String(style.actualizado))}</p></CardContent>
        <CardFooter className="flex-wrap"><NewProject style={{ id: style.id, name: style.nombre }} trigger={<Button type="button" variant="outline" aria-label={`Usar estilo ${style.nombre}`}>Usar estilo</Button>} /><Button asChild variant="ghost"><Link href={`/estilo/${idPath(style.id)}`} aria-label={`Ver estilo ${style.nombre}`}>Ver ajustes</Link></Button></CardFooter>
      </Card>)}
    </div> : <Empty icon={<Layers3 />} title="Todavía no hay estilos" hint="Los estilos de canal guardados en tu estudio van a aparecer acá."><Button asChild variant="outline"><Link href="/studio">Volver a proyectos</Link></Button></Empty>}
  </div>;
}
