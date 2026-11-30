"use client";

import { useState, type FormEvent } from "react";
import { ArrowRight, Eye, EyeOff, LockKeyhole } from "lucide-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Alert, Spinner } from "@/components/ui/feedback";
import { Input } from "@/components/ui/input";
import { apiMessage, mutateApi } from "./api";

const loginResult = z.object({ redirect: z.string() });

export function LoginForm({ destination }: { destination: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [show, setShow] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    const fields = new FormData(event.currentTarget);
    try {
      const response = await mutateApi("POST", "/api/login", loginResult, { username: fields.get("username") || undefined, password: fields.get("password"), next: destination });
      window.location.assign(response.redirect);
    } catch (failure) {
      setError(apiMessage(failure));
      setBusy(false);
    }
  }

  return <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-5">
    <FieldGroup>
      <Field><FieldLabel htmlFor="studio-username">Usuario</FieldLabel><Input id="studio-username" name="username" autoComplete="username" maxLength={100} /></Field>
      <Field><FieldLabel htmlFor="studio-password">Contraseña</FieldLabel>
        <div className="relative"><Input id="studio-password" name="password" type={show ? "text" : "password"} autoComplete="current-password" required maxLength={1024} className="pr-12" />
          <Button type="button" size="icon" variant="ghost" className="absolute top-0.5 right-0.5" aria-label={show ? "Ocultar contraseña" : "Mostrar contraseña"} onClick={() => setShow(!show)}>{show ? <EyeOff /> : <Eye />}</Button>
        </div>
      </Field>
    </FieldGroup>
    {error && <Alert>{error}</Alert>}
    <Button type="submit" size="lg" className="justify-between" disabled={busy}>{busy ? <><Spinner /> Ingresando</> : <>Entrar al estudio <ArrowRight data-icon="inline-end" /></>}</Button>
    <p className="flex items-center gap-2 text-xs text-muted-foreground"><LockKeyhole className="size-3.5" /> Acceso privado de Delta Labs</p>
  </form>;
}
