"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { isAxiosError } from "axios";
import { ArrowRight, Eye, EyeOff } from "lucide-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Alert, Spinner } from "@/components/ui/feedback";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { LOGIN_LIMITS } from "@/constants/login.constant";
import { apiMessage, mutateApi } from "./api";

const loginResult = z.object({ redirect: z.string() });
const loginFields = z.object({
  username: z.string().trim().max(LOGIN_LIMITS.username, "El usuario es demasiado largo."),
  password: z.string().min(1, "Ingresá tu contraseña.").max(LOGIN_LIMITS.password, "La contraseña es demasiado larga."),
});
interface FieldErrors { username?: string; password?: string }

export function LoginForm({ destination }: { destination: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [show, setShow] = useState(false);
  const usernameRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (fieldErrors.username) usernameRef.current?.focus();
    else if (fieldErrors.password) passwordRef.current?.focus();
  }, [fieldErrors]);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy) return;
    setError("");
    setFieldErrors({});
    const fields = new FormData(event.currentTarget);
    const parsed = loginFields.safeParse({ username: fields.get("username"), password: fields.get("password") });
    if (!parsed.success) {
      const errors = z.flattenError(parsed.error).fieldErrors;
      setFieldErrors({ username: errors.username?.[0], password: errors.password?.[0] });
      return;
    }
    setBusy(true);
    try {
      const response = await mutateApi("POST", "/api/login", loginResult, {
        username: parsed.data.username || undefined, password: parsed.data.password, next: destination,
      });
      window.location.assign(response.redirect);
    } catch (failure) {
      if (isAxiosError(failure) && failure.response?.status === 401) {
        setFieldErrors({ password: "Usuario o contraseña incorrectos. Revisá los datos y volvé a intentar." });
      } else {
        setError(apiMessage(failure));
      }
      setBusy(false);
    }
  }

  function clearErrors(): void {
    setFieldErrors({});
    setError("");
  }

  return <form noValidate aria-busy={busy} onSubmit={(event) => void submit(event)} onChange={clearErrors} className="flex flex-col gap-6">
    <FieldGroup className="gap-6">
      <Field data-invalid={Boolean(fieldErrors.username)} data-disabled={busy}>
        <FieldLabel htmlFor="studio-username">Usuario</FieldLabel>
        <InputGroup><InputGroupInput ref={usernameRef} id="studio-username" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false}
          maxLength={LOGIN_LIMITS.username} disabled={busy} aria-invalid={Boolean(fieldErrors.username)} aria-describedby="studio-username-hint studio-username-error" /></InputGroup>
        <FieldDescription id="studio-username-hint">Opcional si usás el acceso por contraseña.</FieldDescription>
        <FieldError id="studio-username-error">{fieldErrors.username}</FieldError>
      </Field>
      <Field data-invalid={Boolean(fieldErrors.password)} data-disabled={busy}>
        <FieldLabel htmlFor="studio-password">Contraseña</FieldLabel>
        <InputGroup>
          <InputGroupInput ref={passwordRef} id="studio-password" name="password" type={show ? "text" : "password"} autoComplete="current-password" required
            maxLength={LOGIN_LIMITS.password} disabled={busy} aria-invalid={Boolean(fieldErrors.password)} aria-describedby="studio-password-error" />
          <InputGroupAddon align="inline-end">
            <Button type="button" size="icon" variant="ghost" disabled={busy} aria-label={show ? "Ocultar contraseña" : "Mostrar contraseña"}
              aria-controls="studio-password" aria-pressed={show} onClick={() => setShow(!show)}>{show ? <EyeOff /> : <Eye />}</Button>
          </InputGroupAddon>
        </InputGroup>
        <FieldError id="studio-password-error">{fieldErrors.password}</FieldError>
      </Field>
    </FieldGroup>
    {error && <Alert>{error}</Alert>}
    <Button type="submit" size="lg" className="min-h-12 w-full justify-between" disabled={busy}>
      {busy ? <><span role="status">Ingresando…</span><Spinner /></> : <>Entrar al estudio <ArrowRight data-icon="inline-end" /></>}
    </Button>
  </form>;
}
