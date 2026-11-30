"use client";

import { ThemeProvider, useTheme } from "next-themes";
import type { ReactNode } from "react";
import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";

export function StudioTheme({ children }: { children: ReactNode }) {
  return <ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false} disableTransitionOnChange>{children}</ThemeProvider>;
}

export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  return <Button type="button" variant="ghost" size="icon" aria-label="Cambiar tema" title="Cambiar tema"
    onClick={() => setTheme(resolvedTheme === "light" ? "dark" : "light")}>
    <Sun className="hidden dark:block" /><Moon className="dark:hidden" />
  </Button>;
}
