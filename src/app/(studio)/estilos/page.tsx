import Image from "next/image";
import Link from "next/link";
import { Layers3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Empty } from "@/components/ui/feedback";
import { idPath, localMedia } from "@/components/studio/api";
import { NewProject } from "@/components/studio/new-project";
import { requirePageSession } from "@/server/services/page-session";
import { listPresets } from "@/server/services/preset.service";

export const metadata = { title: "Estilos" };

export default async function StylesPage() {
  const { studioId } = await requirePageSession("/estilos");
  const catalog = await listPresets(studioId, true);
  const presets = Array.isArray(catalog.presets) ? catalog.presets : [];
  return <div className="grid gap-5">
    <header><h1 className="text-3xl font-extrabold tracking-[-.055em]">Estilos</h1><p className="mt-2 text-sm text-muted-foreground">Usá un estilo guardado como punto de partida para un video.</p></header>
    {presets.length ? <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {presets.map((style, index) => {
        const thumbnail = localMedia.safeParse(style.miniatura).data;
        return <article className="surface grid overflow-hidden" key={style.id}>
          <div className="project-cover" data-tone={(index + 2) % 4}>{thumbnail ? <Image src={thumbnail} alt="" fill unoptimized sizes="350px" className="object-cover" /> : <Layers3 className="size-8" />}</div>
          <div className="flex min-w-0 flex-col items-start gap-3 p-4">
            <h2 className="break-words text-lg font-extrabold">{style.nombre}</h2>
            {style.nota && <p className="line-clamp-3 break-words text-sm text-muted-foreground">{style.nota}</p>}
            <div className="mt-auto flex flex-wrap gap-2"><NewProject style={{ id: style.id, name: style.nombre }} trigger={<Button variant="outline">Usar estilo</Button>} />
              <Button asChild variant="ghost"><Link href={`/estilo/${idPath(style.id)}`}>Ver ajustes</Link></Button></div>
          </div>
        </article>;
      })}
    </div> : <Empty icon={<Layers3 />} title="Todavía no hay estilos" hint="Los estilos de canal guardados en tu estudio aparecen acá." />}
  </div>;
}
