"use client";

import { useEffect, useRef, useState } from "react";
import { z } from "zod";

export function useEditorValidation() {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => { formRef.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus(); }, [errors]);

  function validate<T>(schema: z.ZodType<T>, fields: unknown, form?: HTMLFormElement | null): T | undefined {
    if (form) formRef.current = form;
    const parsed = schema.safeParse(fields);
    if (parsed.success) { setErrors({}); return parsed.data; }
    const messages: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0]);
      if (!messages[key]) messages[key] = issue.message;
    }
    setErrors(messages);
  }

  return { errors, validate, clear: () => setErrors({}) };
}
