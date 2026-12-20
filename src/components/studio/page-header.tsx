import type { ReactNode } from "react";

export function StudioPageHeader({ title, description, actions, eyebrow = "ESPACIO DE TRABAJO" }: { title: string; description: string; actions?: ReactNode; eyebrow?: string }) {
  return <header className="flex min-w-0 flex-col items-start justify-between gap-6 sm:flex-row sm:items-center">
    <div className="w-full min-w-0 sm:w-auto sm:flex-1"><p className="text-xs font-semibold tracking-[.12em] text-muted-foreground">{eyebrow}</p><h1 className="mt-3 break-words text-[32px] font-semibold leading-tight tracking-[-.02em] [overflow-wrap:anywhere] sm:text-[40px]">{title}</h1><p className="mt-3 max-w-xl text-sm leading-relaxed text-muted-foreground">{description}</p></div>
    {actions && <div className="shrink-0">{actions}</div>}
  </header>;
}
