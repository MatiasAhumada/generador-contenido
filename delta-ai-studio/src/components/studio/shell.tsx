"use client";

import type { ReactNode } from "react";
import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, Clapperboard, LayoutGrid, Layers3, ListVideo, LogOut, MessageSquare, Settings2, Trash2 } from "lucide-react";
import { Alert, Spinner } from "@/components/ui/feedback";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Brand } from "./brand";
import { ThemeToggle } from "./theme";
import { apiMessage, jsonMap, mutateApi } from "./api";

const navigation = [
  { href: "/studio", label: "Proyectos", icon: LayoutGrid },
  { href: "/estilos", label: "Estilos", icon: Layers3 },
  { href: "/trabajos", label: "Trabajos", icon: ListVideo },
  { href: "/configuracion", label: "Ajustes", icon: Settings2 },
  { href: "/papelera", label: "Papelera", icon: Trash2 },
];

export function StudioShell({ name, children }: { name: string; children: ReactNode }) {
  const path = usePathname();
  const section = navigation.find((item) => item.href === path || path.startsWith(`${item.href}/`) ||
    (item.href === "/trabajos" && path.startsWith("/trabajo/")) || (item.href === "/estilos" && path.startsWith("/estilo/")));
  const editing = path.startsWith("/proyecto/");
  const initials = name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "D";
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState("");

  async function logout() {
    setLeaving(true);
    setError("");
    try {
      await mutateApi("POST", "/api/logout", jsonMap);
      window.location.replace("/login");
    } catch (failure) {
      setError(apiMessage(failure));
      setLeaving(false);
    }
  }

  return <div className="app-frame">
    <a href="#contenido" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:bg-card focus:p-3">Saltar al contenido</a>
    <aside className="desktop-nav flex-col border-r border-border px-4 py-5" aria-label="Barra del estudio">
      <div className="mb-12 px-2"><Brand /></div>
      <nav aria-label="Navegación principal" className="flex flex-col gap-1">
        {navigation.map(({ href, label, icon: Icon }) => {
          const chosen = section?.href === href || (editing && href === "/studio");
          return <Link key={href} href={href} aria-current={chosen ? "page" : undefined}
            className={cn("group flex min-h-11 items-center gap-3 rounded-md px-3 text-sm font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground", chosen && "bg-accent text-accent-foreground")}>
            <Icon className="size-[17px]" /><span>{label}</span>{chosen && <span aria-hidden className="ml-auto size-1.5 rounded-full bg-current" />}
          </Link>;
        })}
      </nav>
      <div className="mt-auto border-t pt-4">
        <div className="flex items-center gap-2 px-1">
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-accent text-xs font-bold text-accent-foreground">{initials}</span>
          <span className="min-w-0 flex-1 truncate text-sm font-semibold" title={name}>{name}</span>
          <Button variant="ghost" size="icon" title="Cerrar sesión" aria-label="Cerrar sesión" disabled={leaving} onClick={() => void logout()}>{leaving ? <Spinner /> : <LogOut />}</Button>
        </div>
      </div>
    </aside>
    <div className="workspace">
      <header className="studio-header flex h-15 items-center justify-between gap-4 px-4 sm:px-7 lg:h-17 lg:px-9">
        <div className="lg:hidden"><Brand small /></div>
        <div className="hidden min-w-0 items-center gap-2 text-sm lg:flex">
          <Clapperboard className="size-4 shrink-0 text-muted-foreground" />
          <Link href="/studio" className="text-muted-foreground hover:text-foreground">Estudio</Link><ChevronRight className="size-3 shrink-0 text-muted-foreground" />
          <span className="truncate font-semibold">{editing ? "Editor" : (path === "/asistente" ? "Asistente" : section?.label ?? "Estudio")}</span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Button asChild variant="ghost" size="icon"><Link href="/asistente" aria-label="Abrir asistente" title="Asistente"><MessageSquare /></Link></Button>
          <ThemeToggle />
          <span title={name} className="ml-1 hidden size-8 place-items-center rounded-full bg-accent text-xs font-extrabold text-accent-foreground lg:grid">{initials}</span>
          <Button variant="ghost" size="icon" className="lg:hidden" title="Cerrar sesión" aria-label="Cerrar sesión" disabled={leaving} onClick={() => void logout()}>{leaving ? <Spinner /> : <LogOut />}</Button>
        </div>
      </header>
      <main className="workspace-content" id="contenido">
        {error && <div className="mb-4"><Alert>{error}</Alert></div>}
        {children}
      </main>
    </div>
    <nav aria-label="Navegación móvil" className="mobile-nav fixed inset-x-0 bottom-0 z-40 items-center justify-around border-t border-border">
      {navigation.map(({ href, label, icon: Icon }) => {
        const chosen = section?.href === href || (editing && href === "/studio");
        return <Link key={href} href={href} aria-current={chosen ? "page" : undefined} className={cn("flex min-h-15 min-w-0 flex-1 flex-col items-center justify-center gap-1 px-0.5 text-[10px] font-semibold text-muted-foreground", chosen && "text-accent-foreground")}>
          <Icon className="size-[19px]" /><span className="truncate">{label}</span>
        </Link>;
      })}
    </nav>
  </div>;
}
