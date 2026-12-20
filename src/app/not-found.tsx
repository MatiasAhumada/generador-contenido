import Link from "next/link";
import { FileQuestion } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Empty } from "@/components/ui/feedback";

export default function NotFound() {
  return <div className="mx-auto max-w-lg p-5">
    <Empty icon={<FileQuestion />} title="Página no disponible" hint="El enlace puede haber cambiado o el recurso ya no está disponible en tu estudio.">
      <Button asChild variant="outline"><Link href="/studio">Volver a proyectos</Link></Button>
    </Empty>
  </div>;
}
