"use client";

import { useCallback, useState, type FormEvent } from "react";
import { MessageSquare, Send } from "lucide-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Alert, Empty, Spinner } from "@/components/ui/feedback";
import { Field, FieldLabel } from "@/components/ui/field";
import { NativeSelect, Textarea } from "@/components/ui/input";
import { apiMessage, conversationSchema, idPath, mutateApi, readApi, type StudioProject } from "./api";
import { JobMonitor } from "./job-monitor";

const endpoint = "/api/asistente/charlas";
const reply = { listo: "", pensando: "Preparando respuesta…", cancelado: "Consulta cancelada.", error: "No se pudo responder." } as const;

export function StudioAssistant({ initial, projects, selected }: {
  initial?: z.output<typeof conversationSchema>; projects: StudioProject[]; selected: string;
}) {
  const [chat, setChat] = useState(initial);
  const [project, setProject] = useState(initial?.proyecto || selected);
  const [question, setQuestion] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const chatKey = chat?.id;
  const pending = chat?.ocupada ? chat.turnos.at(-1)?.trabajo_id : undefined;
  const refresh = useCallback(() => {
    if (!chatKey) return;
    void readApi(`${endpoint}/${idPath(chatKey)}`, conversationSchema).then(setChat).catch((failure) => setError(apiMessage(failure)));
  }, [chatKey]);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!question.trim() || sending || chat?.ocupada) return;
    setSending(true);
    setError("");
    try {
      const current = chat ?? await mutateApi("POST", endpoint, conversationSchema);
      setChat(current);
      const address = new URL(window.location.href);
      address.searchParams.set("charla", current.id);
      window.history.replaceState(null, "", address);
      const next = await mutateApi("POST", `${endpoint}/${idPath(current.id)}/mensajes`, conversationSchema,
        { texto: question.trim(), proyecto: project, pantalla: { pestana: "asistente" } });
      setChat(next);
      setQuestion("");
    } catch (failure) { setError(apiMessage(failure)); }
    finally { setSending(false); }
  }

  return <div className="grid max-w-4xl gap-5">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div><h1 className="text-3xl font-extrabold tracking-[-.055em]">Asistente</h1><p className="mt-2 text-sm text-muted-foreground">Consultá el estado de tus proyectos, trabajos y consumo.</p></div>
      {chat && <Button type="button" variant="outline" disabled={sending || chat.ocupada} onClick={() => {
        setChat(undefined);
        setQuestion("");
        setError("");
        const address = new URL(window.location.href);
        address.searchParams.delete("charla");
        window.history.replaceState(null, "", address);
      }}>Nueva charla</Button>}
    </header>
    {chat?.turnos.length ? <ol className="surface grid gap-4 p-4 sm:p-6" aria-label="Conversación">
      {chat.turnos.map((turn) => <li key={turn.n} className={turn.quien === "tu" ? "ml-5 rounded-lg bg-accent p-3 sm:ml-16" : "mr-5 rounded-lg bg-muted p-3 sm:mr-16"}>
        <p className="text-xs font-bold text-muted-foreground">{turn.quien === "tu" ? "Vos" : "Asistente"}</p>
        <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6">{turn.texto || reply[turn.estado] || "Respuesta pendiente"}</p>
      </li>)}
    </ol> : <Empty icon={<MessageSquare />} title="Empezá una charla" hint="Preguntá qué etapas están listas o cuánto consumió un proyecto." />}
    {pending && <JobMonitor key={pending} id={pending} onTerminal={refresh} />}
    {error && <Alert>{error}</Alert>}
    <form className="surface grid gap-4 p-4 sm:p-6" onSubmit={(event) => void send(event)}>
      <Field><FieldLabel htmlFor="assistant-project">Proyecto de contexto</FieldLabel><NativeSelect id="assistant-project" value={project} disabled={sending || chat?.ocupada} onChange={(event) => setProject(event.target.value)}>
        <option value="">Todo el estudio</option>{projects.map((item) => <option key={item.id} value={item.id}>{item.nombre}</option>)}
      </NativeSelect></Field>
      <Field><FieldLabel htmlFor="assistant-question">Tu consulta</FieldLabel><Textarea id="assistant-question" value={question} onChange={(event) => setQuestion(event.target.value)} required maxLength={8000} placeholder="¿Qué etapas están listas?" /></Field>
      <div><Button type="submit" disabled={sending || chat?.ocupada}>{sending ? <Spinner /> : <Send data-icon="inline-start" />}Enviar consulta</Button></div>
    </form>
  </div>;
}
