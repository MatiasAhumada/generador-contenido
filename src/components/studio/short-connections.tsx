"use client";

import { useState, type FormEvent } from "react";
import { ArrowUpRight, AudioLines, Check, CheckCheck, Eye, EyeOff, ImagePlus, KeyRound, LogOut, RefreshCw, ShieldCheck, Sparkles, Unplug } from "lucide-react";
import { motion } from "framer-motion";
import type { ConnectionAction, ConnectionSetup } from "@/interfaces/connection.interface";
import { connectionActionSchema } from "@/schemas/connection.schema";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Alert, Spinner } from "@/components/ui/feedback";
import { GenericModal } from "@/components/ui/generic-modal";

interface ConnectionProps {
  setup?: ConnectionSetup; loading: boolean; busy: boolean; error: string;
  act: (action: ConnectionAction) => Promise<boolean>; refresh: () => Promise<void>;
}
type ConnectionName = "codex" | "cartesia" | "openrouter";
const services = [
  { id: "codex" as const, name: "Codex", role: "Guion y dirección", icon: Sparkles },
  { id: "cartesia" as const, name: "Cartesia", role: "Voz alternativa", icon: AudioLines },
  { id: "openrouter" as const, name: "OpenRouter", role: "Voz predeterminada", icon: ImagePlus },
];

function CredentialModal({ provider, setup, busy, act, done }: { provider: "cartesia" | "openrouter"; setup: ConnectionSetup; busy: boolean; act: ConnectionProps["act"]; done: () => void }) {
  const [visible, setVisible] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const configured = setup[provider];
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || busy) return;
    const form = new FormData(event.currentTarget);
    const key = String(form.get("clave") ?? "").trim();
    if (!key && !configured) { setError("Ingresá la clave de tu cuenta."); return; }
    const credential = connectionActionSchema.safeParse({ accion: "clave", proveedor: provider, clave: key });
    if (key && !credential.success) { setError("La clave no puede incluir espacios."); return; }
    setError(""); setPending(true);
    try {
      if (key && credential.success && !await act(credential.data)) return;
      done();
    } finally { setPending(false); }
  }
  return <form onSubmit={(event) => void save(event)} className="flex flex-col gap-5">
    <Field data-invalid={Boolean(error)}><FieldLabel htmlFor={`setup-${provider}`}>{configured ? "Reemplazar clave" : "Tu API key"}</FieldLabel><div className="relative"><Input autoFocus id={`setup-${provider}`} name="clave" type={visible ? "text" : "password"} autoComplete="new-password" placeholder={configured ? "Dejá vacío para conservar tu clave" : "Pegá tu clave acá"} maxLength={1000} disabled={pending || busy || !setup.almacen} className="min-h-12 pr-12" aria-invalid={Boolean(error)} /><Button type="button" variant="ghost" size="icon" aria-label={visible ? "Ocultar clave" : "Mostrar clave"} onClick={() => setVisible(!visible)} className="absolute right-0.5 top-0.5">{visible ? <EyeOff /> : <Eye />}</Button></div></Field>
    {configured && <p className="flex items-center gap-2 text-xs text-success"><ShieldCheck className="size-4" />Hay una clave guardada en este estudio.</p>}
    {error && <FieldError>{error}</FieldError>}
    {!setup.almacen && <Alert>No se pudo abrir el almacén de claves. Revisá los permisos del servidor y reintentá.</Alert>}
    <div className="flex items-start gap-2 rounded-xl bg-muted px-4 py-3 text-xs leading-relaxed text-muted-foreground"><ShieldCheck className="mt-0.5 size-4 shrink-0" />Tu clave se guarda cifrada. Sigue disponible al cerrar sesión o reiniciar la app.</div>
    <Button type="submit" size="lg" disabled={pending || busy || !setup.almacen} className="w-full rounded-xl">{pending || busy ? <Spinner /> : <CheckCheck />}Guardar conexión</Button>
  </form>;
}

export function ShortConnections({ setup, loading, busy, error, act, refresh }: ConnectionProps) {
  const [active, setActive] = useState<ConnectionName | null>(null);
  const [checking, setChecking] = useState(false);
  const [notice, setNotice] = useState("");
  const states = { codex: Boolean(setup?.codex.conectado), cartesia: Boolean(setup?.cartesia), openrouter: Boolean(setup?.openrouter) };
  const connected = Object.values(states).filter(Boolean).length;
  async function check() {
    setChecking(true); setNotice("");
    try { if (await act({ accion: "comprobar" })) setNotice("Conexiones comprobadas."); }
    finally { setChecking(false); }
  }
  return <section aria-label="Conexiones del estudio" className="connections-strip">
    <div className="mb-3 flex items-center justify-between gap-3 px-1 text-xs"><p className="font-medium text-muted-foreground">{setup?.listo ? "Listo para generar" : "Conectá Codex y OpenRouter"}</p><span className="flex items-center gap-2 text-muted-foreground">{loading && <Spinner />}{connected} de 3 conectados · Cartesia opcional</span></div>
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">{services.map(({ id, name, role, icon: Icon }, index) => <motion.div key={id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 + index * 0.06 }} whileHover={{ y: -4 }} whileTap={{ scale: 0.98 }}><Button id={`connect-${id}`} variant="outline" onClick={() => { setActive(id); setNotice(""); }} disabled={loading} className="connection-tile min-h-21 w-full justify-start gap-3 rounded-2xl p-4 text-left" aria-label={`${states[id] ? "Configurar" : "Conectar"} ${name}`}><span className="connection-icon grid size-10 shrink-0 place-items-center rounded-xl"><Icon className="size-5" /></span><span className="flex min-w-0 flex-1 flex-col gap-1"><span className="text-sm font-semibold">{name}</span><span className="text-[11px] font-normal text-muted-foreground">{role}</span></span><span className="shrink-0 text-accent-foreground">{states[id] ? <Check className="size-4 text-success" /> : <ArrowUpRight className="size-4" />}</span></Button></motion.div>)}</div>
    {error && !active && <div className="mt-3"><Alert>{error}<Button variant="ghost" size="sm" onClick={() => void refresh()}>Reintentar</Button></Alert></div>}
    {services.map(({ id, name, icon: Icon }) => <GenericModal key={id} returnFocusId={`connect-${id}`} open={active === id} onOpenChange={(open) => { if (!open) setActive(null); }} title={id === "codex" ? "Tu creatividad, con Codex." : `Conectá ${name}`} description={id === "codex" ? "Usá tu cuenta de ChatGPT para investigar y dar forma a cada historia." : "Configurá la conexión una vez. El estudio la recuerda por vos."} busy={busy}>
      <div className="flex items-center gap-3 rounded-xl border border-border bg-muted/50 p-4"><span className="connection-icon grid size-11 place-items-center rounded-xl"><Icon className="size-5" /></span><div className="text-sm font-semibold">{name}<p className="mt-1 text-xs font-normal text-muted-foreground">{states[id] ? "Conexión guardada" : "Configuración pendiente"}</p></div></div>
      {error && <Alert>{error}</Alert>}
      {id !== "codex" && setup && <CredentialModal provider={id} setup={setup} busy={busy} act={act} done={() => setActive(null)} />}
      {id === "codex" && setup && <div className="flex flex-col gap-4">
        {setup.codex.error && <Alert>{setup.codex.error}</Alert>}
        {setup.codex.conectado ? <><p role="status" className="flex items-center gap-2 text-sm text-success"><ShieldCheck className="size-4" />Sesión conectada · {setup.codex.plan ?? "ChatGPT"}</p><Button variant="outline" disabled={busy} onClick={() => void act({ accion: "desconectar" })}><Unplug />Desconectar Codex</Button></> : setup.codex.login ? <><p role="status" className="flex items-center gap-2 text-sm"><Spinner />Esperando que completes el acceso…</p>{setup.codex.login.codigo && <code className="select-all rounded-xl bg-muted p-4 text-center font-mono text-xl tracking-widest" aria-label="Código de acceso de Codex">{setup.codex.login.codigo}</code>}{setup.codex.login.url && <Button asChild><a href={setup.codex.login.url} target="_blank" rel="noopener noreferrer">Continuar en ChatGPT<ArrowUpRight /></a></Button>}{setup.simulado && <><p className="text-xs text-muted-foreground">Acceso de prueba, sin conectar una cuenta real.</p><Button disabled={busy} onClick={() => void act({ accion: "completar_simulacion" })}>Completar acceso simulado</Button></>}<p className="text-xs leading-relaxed text-muted-foreground">Al terminar, volvés al estudio y la conexión queda guardada.</p><Button variant="ghost" disabled={busy} onClick={() => void act({ accion: "cancelar" })}>Cancelar conexión</Button></> : <><Button size="lg" disabled={busy} onClick={() => void act({ accion: "conectar" })} className="min-h-12 rounded-xl">{busy ? <Spinner /> : <LogOut />}Iniciar sesión en Codex<ArrowUpRight /></Button><p className="text-center text-xs text-muted-foreground">El acceso se completa en la página oficial de ChatGPT.</p></>}
      </div>}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4"><Button size="sm" variant="ghost" disabled={busy || checking} onClick={() => void check()}>{checking ? <Spinner /> : <KeyRound />}Comprobar</Button><Button size="sm" variant="ghost" disabled={busy} onClick={() => void refresh()}><RefreshCw />Actualizar</Button></div>{notice && <p role="status" className="text-sm text-success">{notice}</p>}
    </GenericModal>)}
  </section>;
}
