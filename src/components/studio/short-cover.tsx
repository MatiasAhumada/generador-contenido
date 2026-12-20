"use client";

import { useState } from "react";
import { Clapperboard } from "lucide-react";

export function ShortCover({ src }: { src?: string | null }) {
  const [failed, setFailed] = useState("");
  if (src && failed !== src) return <img src={src} alt="" loading="lazy" decoding="async" width={540} height={720} onError={() => setFailed(src)} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />;
  return <div className="short-video-placeholder flex h-full w-full items-center justify-center" data-cover-fallback><Clapperboard className="size-10 stroke-1 text-accent-foreground/70" /></div>;
}
