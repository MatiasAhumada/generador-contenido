"use client";

import { ThemeProvider, useTheme } from "next-themes";
import { useId, useSyncExternalStore, type ReactNode } from "react";
import { Moon, Sun } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

const subscribe = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;

export function StudioTheme({ children }: { children: ReactNode }) {
  return <ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false} disableTransitionOnChange>{children}</ThemeProvider>;
}

export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const { resolvedTheme, setTheme } = useTheme();
  const hydrated = useSyncExternalStore(subscribe, clientSnapshot, serverSnapshot);
  const id = useId();
  return <div className="flex min-h-11 shrink-0 items-center gap-2">
    <label htmlFor={id} className="flex min-h-11 cursor-pointer items-center gap-2 text-xs font-medium text-muted-foreground">
      {!hydrated || resolvedTheme === "dark" ? <Moon aria-hidden="true" className="size-4" /> : <Sun aria-hidden="true" className="size-4" />}<span className={compact ? "sr-only" : "sr-only sm:not-sr-only"}>Modo oscuro</span>
    </label>
    <Switch id={id} checked={hydrated && resolvedTheme === "dark"} disabled={!hydrated} className={cn(!hydrated && "invisible")}
      onCheckedChange={(checked) => setTheme(checked ? "dark" : "light")} />
  </div>;
}
