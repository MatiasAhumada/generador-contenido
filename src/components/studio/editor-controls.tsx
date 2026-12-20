"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { FieldLabel } from "@/components/ui/field";
import { Alert } from "@/components/ui/feedback";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { EditorActions } from "@/interfaces/editor.interface";

export function EditorSelect({ id, options, error, value, defaultValue, onValueChange, ...props }: { id: string; options: readonly { value: string; label: string }[]; error?: string; name?: string; value?: string; defaultValue?: string; disabled?: boolean; onValueChange?: (selection: string) => void }) {
  const [uncontrolledSelection, setUncontrolledSelection] = useState(defaultValue ?? "");
  const controlled = value != null;
  const selection = value ?? uncontrolledSelection;
  const label = options.find((option) => option.value === selection)?.label;
  return <Select {...props} value={selection} onValueChange={(next) => { if (!controlled) setUncontrolledSelection(next); onValueChange?.(next); }}><SelectTrigger id={id} aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : undefined}><SelectValue placeholder="Elegí una opción">{label}</SelectValue></SelectTrigger><SelectContent><SelectGroup>{options.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectGroup></SelectContent></Select>;
}

export function EditorCheckbox({ id, children, ...props }: { id: string; children: ReactNode; name?: string; checked?: boolean; defaultChecked?: boolean; disabled?: boolean; onCheckedChange?: (checked: boolean | "indeterminate") => void }) {
  return <FieldLabel htmlFor={id} className="flex min-h-11 cursor-pointer items-center gap-3 py-2"><Checkbox id={id} {...props} /><span>{children}</span></FieldLabel>;
}

export function EditorFeedback({ actions, path }: { actions: EditorActions; path: string }) {
  if (actions.feedback?.path !== path) return null;
  return <>{actions.feedback.error && <Alert>{actions.feedback.error}</Alert>}{actions.feedback.notice && <Alert tone="success">{actions.feedback.notice}</Alert>}</>;
}

export function EditorDisclosure({ title, children }: { title: string; children: ReactNode }) {
  return <Collapsible className="min-w-0"><CollapsibleTrigger asChild><Button type="button" variant="outline" className="group h-auto min-h-12 w-full justify-between text-left"><span className="min-w-0 whitespace-normal">{title}</span><ChevronDown data-icon="inline-end" className="transition-transform group-data-[state=open]:rotate-180" /></Button></CollapsibleTrigger><CollapsibleContent className="pt-6">{children}</CollapsibleContent></Collapsible>;
}
