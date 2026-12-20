"use client";

import { useState } from "react";
import Image from "next/image";
import { Layers3 } from "lucide-react";

export function StyleArtwork({ src, label }: { src?: string; label: string }) {
  const [failed, setFailed] = useState(false);
  return <div className="relative grid aspect-video min-w-0 place-items-center overflow-hidden rounded-lg bg-muted text-muted-foreground">
    {src && !failed ? <Image src={src} alt={label} fill unoptimized sizes="(max-width: 639px) 90vw, 420px" className="object-cover" onError={() => setFailed(true)} /> : <div role="img" aria-label={label} className="flex flex-col items-center gap-3 p-4"><Layers3 aria-hidden="true" className="size-8" /><span className="text-xs">Sin miniatura</span></div>}
  </div>;
}
