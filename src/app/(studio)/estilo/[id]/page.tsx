import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { StyleSettings } from "@/components/studio/style-settings";
import { StyleMoodboard } from "@/components/studio/style-moodboard";
import { StyleArtwork } from "@/components/studio/style-artwork";
import { EditorPanel } from "@/components/studio/editor-fields";
import { localMedia } from "@/components/studio/api";
import { presetIdSchema, slugSchema } from "@/server/domain/project-input";
import { providerMode } from "@/server/config/worker";
import { presetBlock } from "@/server/domain/preset";
import { requirePageSession } from "@/server/services/page-session";
import { listPresets } from "@/server/services/preset.service";

export const metadata = { title: "Estilo" };

export default async function StylePage({ params }: PageProps<"/estilo/[id]">) {
  const id = presetIdSchema.safeParse((await params).id);
  if (!id.success) notFound();
  const { studioId } = await requirePageSession(`/estilo/${encodeURIComponent(id.data)}`);
  const catalog = await listPresets(studioId, true);
  if (!Array.isArray(catalog.presets)) notFound();
  const style = catalog.presets.find((preset) => preset.id === id.data);
  if (!style) notFound();
  const initial = { id: style.id, name: style.nombre, note: style.nota, language: z.string().safeParse(style.idioma).data ?? "",
    guidance: z.string().safeParse(presetBlock(style.datos.guion).instrucciones).data ?? "", rhythm: z.string().safeParse(style.origen.ritmo).data ?? "" };
  const references = z.array(localMedia).safeParse(presetBlock(style.datos.estilo).referencias).data ?? [];
  const workshop = slugSchema.safeParse(style.origen.taller).data;
  return <div className="grid min-w-0 gap-6">
    <Button asChild variant="ghost" size="sm" className="w-fit"><Link href="/estilos"><ArrowLeft data-icon="inline-start" />Estilos</Link></Button>
    <StyleSettings key={initial.id} initial={initial}>
      {references.length > 0 && <EditorPanel title="Referencias visuales" description="Imágenes guardadas que se copian al usar este estilo."><div className="grid grid-cols-2 gap-4">{references.map((reference, index) => <StyleArtwork key={reference} src={reference} label={`Referencia ${index + 1} del estilo`} />)}</div></EditorPanel>}
      <StyleMoodboard project={workshop} simulated={providerMode() === "fixture"} />
    </StyleSettings>
  </div>;
}
