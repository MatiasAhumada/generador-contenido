"use client";

import { CircleAlert, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Empty } from "@/components/ui/feedback";

export function CollectionError({ title, retry }: { title: string; retry: () => void }) {
  return <div role="alert"><Empty icon={<CircleAlert />} title={title} hint="No se pudieron recuperar los datos. Volvé a intentar en unos segundos.">
    <Button type="button" variant="outline" onClick={retry}><RotateCcw data-icon="inline-start" />Reintentar</Button>
  </Empty></div>;
}
