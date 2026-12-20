"use client";

import { useState, type ReactNode } from "react";
import { LogOut } from "lucide-react";
import { motion } from "framer-motion";
import { Alert, Spinner } from "@/components/ui/feedback";
import { Button } from "@/components/ui/button";
import { Brand } from "./brand";
import { ThemeToggle } from "./theme";
import { apiMessage, jsonMap, mutateApi } from "./api";

export function StudioShell({ name, children }: { name: string; children: ReactNode }) {
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState("");
  async function logout() {
    if (leaving) return;
    setLeaving(true); setError("");
    try { await mutateApi("POST", "/api/logout", jsonMap); window.location.replace("/login"); }
    catch (failure) { setError(apiMessage(failure)); setLeaving(false); }
  }
  return <div className="app-frame">
    <a href="#contenido" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-card focus:p-3">Saltar al contenido</a>
    <header className="studio-header sticky top-0 z-40"><div className="mx-auto flex min-h-16 max-w-7xl items-center justify-between flex-wrap gap-2 px-[var(--page-gutter)]"><Brand /><nav aria-label="Tu cuenta" className="flex items-center gap-2 sm:gap-5"><ThemeToggle compact /><span aria-hidden="true" className="h-5 w-px bg-border" /><motion.div whileHover={{ y: -2 }} whileTap={{ scale: 0.94 }}><Button variant="ghost" disabled={leaving} onClick={() => void logout()} aria-label="Cerrar sesión" title={`Cerrar sesión de ${name}`} className="rounded-full px-3">{leaving ? <Spinner /> : <LogOut />}<span className="hidden text-xs sm:inline">Cerrar sesión</span></Button></motion.div></nav></div></header>
    <main className="workspace-content" id="contenido" tabIndex={-1}>{error && <div className="mb-5"><Alert>{error}</Alert></div>}{children}</main>
  </div>;
}