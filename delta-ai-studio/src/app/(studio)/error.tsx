"use client";

import { CircleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Empty } from "@/components/ui/feedback";

export default function StudioError({ retry }: { retry: () => void }) {
  return <Empty icon={<CircleAlert />} title="El estudio no se pudo cargar" hint="Volvé a intentar en unos segundos.">
    <Button type="button" variant="outline" onClick={retry}>Reintentar</Button>
  </Empty>;
}
