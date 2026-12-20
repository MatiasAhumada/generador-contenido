"use client";

import { useCallback, useState, type FormEvent } from "react";
import { MessageSquare, Send } from "lucide-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Alert, Badge, Empty, Spinner } from "@/components/ui/feedback";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { apiMessage, conversationSchema, idPath, mutateApi, readApi, type StudioProject } from "./api";
import { JobMonitor } from "./job-monitor";
import { StudioPageHeader } from "./page-header";
import { EditorPanel } from "./editor-fields";
import { EditorSelect } from "./editor-controls";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { STUDIO_CONTEXT_VALUE } from "@/constants/settings.constant";
import { useEditorValidation } from "@/hooks/use-editor-validation";
import { cn } from "@/lib/utils";

const questionSchema = z.object({ texto: z.string().trim().min(1, "Escribí una consulta para el asistente.").max(8000) });
const endpoint = "/api/asistente/charlas";
const reply = { listo: "", pensando: "Preparando respuesta…", cancelado: "Consulta cancelada.", error: "No se pudo responder." } as const;

export function StudioAssistant({ initial, projects, selected, simulated }: {
  initial?: z.output<typeof conversationSchema>; projects: StudioProject[]; selected: string; simulated: boolean;
}) {
  const [chat, setChat] = useState(initial);
  const [project, setProject] = useState(initial?.proyecto || selected);
  const [question, setQuestion] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const validation = useEditorValidation();
  const chatKey = chat?.id;
  const pending = chat?.ocupada ? chat.turnos.at(-1)?.trabajo_id : undefined;
  const refresh = useCallback(() => {
    if (!chatKey) return;
    void readApi(`${endpoint}/${idPath(chatKey)}`, conversationSchema).then(setChat).catch((failure) => setError(apiMessage(failure)));
  }, [chatKey]);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending || chat?.ocupada) return;
    const fields = validation.validate(questionSchema, { texto: question }, event.currentTarget);
    if (!fields) return;
    setSending(true);
    setError("");
    try {
      const current = chat ?? await mutateApi("POST", endpoint, conversationSchema);
      setChat(current);
      const address = new URL(window.location.href);
      address.searchParams.set("charla", current.id);
      window.history.replaceState(null, "", address);
      const next = await mutateApi("POST", `${endpoint}/${idPath(current.id)}/mensajes`, conversationSchema,
        { texto: fields.texto, proyecto: project, pantalla: { pestana: "asistente" } });
      setChat(next);
      setQuestion("");
    } catch (failure) { setError(apiMessage(failure)); }
    finally { setSending(false); }
  }

  return <div className="flex min-w-0 flex-col gap-8">
    <StudioPageHeader title="Asistente" description="Consultá el estado de tus historias, los trabajos y el consumo del estudio." actions={simulated && <Badge>IA simulada</Badge>} />
    {simulated && <Alert tone="info">Las respuestas de este entorno usan un proveedor simulado y los datos de tu estudio.</Alert>}
    <div className="editor-section-grid">
    <div className="flex min-w-0 flex-col gap-6">
    {chat?.turnos.length ? <Card variant="panel"><CardHeader><CardTitle><h2 className="text-xl">Conversación</h2></CardTitle></CardHeader><CardContent><ol className="flex flex-col gap-4" aria-label="Conversación" role="log" aria-live="polite">
      {chat.turnos.map((turn) => <li key={turn.n} className={cn("min-w-0 rounded-lg p-4", turn.quien === "tu" && "ml-4 bg-accent", turn.quien !== "tu" && "mr-4 bg-muted")}>
        <p className="text-xs font-bold text-muted-foreground">{turn.quien === "tu" ? "Vos" : "Asistente"}</p>
        <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6">{turn.texto || reply[turn.estado] || "Respuesta pendiente"}</p>
      </li>)}
    </ol></CardContent></Card> : <Empty icon={<MessageSquare />} title="Empezá una charla" hint="Preguntá qué etapas están listas o cuánto consumió un proyecto." />}
    {pending && <JobMonitor key={pending} id={pending} onTerminal={refresh} />}
    {error && <Alert>{error}</Alert>}
    {chat && <div><Button type="button" variant="outline" disabled={sending || chat.ocupada} onClick={() => {
      setChat(undefined); setQuestion(""); setError(""); validation.clear();
      const address = new URL(window.location.href); address.searchParams.delete("charla"); window.history.replaceState(null, "", address);
    }}>Nueva charla</Button></div>}
    </div>
    <EditorPanel title="Tu consulta" description="Elegí el proyecto que querés revisar o consultá por todo el estudio.">
      <form noValidate onSubmit={(event) => void send(event)}><FieldGroup className="gap-6">
        <Field><FieldLabel htmlFor="assistant-project">Proyecto de contexto</FieldLabel><EditorSelect id="assistant-project" value={project || STUDIO_CONTEXT_VALUE} disabled={sending || chat?.ocupada} onValueChange={(selection) => { if (selection === STUDIO_CONTEXT_VALUE) setProject(""); else setProject(selection); }} options={[{ value: STUDIO_CONTEXT_VALUE, label: "Todo el estudio" }, ...projects.map((entry) => ({ value: entry.id, label: entry.nombre }))]} /></Field>
        <Field data-invalid={Boolean(validation.errors.texto)}><FieldLabel htmlFor="assistant-question">Tu consulta</FieldLabel><Textarea id="assistant-question" value={question} onChange={(event) => { setQuestion(event.target.value); validation.clear(); }} disabled={sending || chat?.ocupada} maxLength={8000} rows={6} placeholder="¿Qué etapas están listas?" aria-invalid={Boolean(validation.errors.texto)} aria-describedby="assistant-question-error" /><FieldError id="assistant-question-error">{validation.errors.texto}</FieldError></Field>
        <div><Button type="submit" disabled={sending || chat?.ocupada}>{sending ? <Spinner /> : <Send data-icon="inline-start" />}{sending ? "Enviando…" : "Enviar consulta"}</Button></div>
      </FieldGroup></form>
    </EditorPanel></div>
  </div>;
}
