import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { StyleSettings } from "@/components/studio/style-settings";
import { presetIdSchema } from "@/server/domain/project-input";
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
  return <div className="grid max-w-3xl gap-4">
    <Button asChild variant="ghost" size="sm" className="w-fit"><Link href="/estilos"><ArrowLeft data-icon="inline-start" />Estilos</Link></Button>
    <StyleSettings key={initial.id} initial={initial} />
  </div>;
}
