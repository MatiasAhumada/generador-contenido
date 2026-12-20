"use client";

import type { ReactNode } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./dialog";

export function GenericModal({ open, onOpenChange, title, description, children, busy = false, className, returnFocusId }: {
  open: boolean; onOpenChange: (open: boolean) => void; title: string; description: string;
  children: ReactNode; busy?: boolean; className?: string; returnFocusId?: string;
}) {
  return <Dialog open={open} onOpenChange={(next) => { if (!busy) onOpenChange(next); }}><DialogContent className={className} closeDisabled={busy} onCloseAutoFocus={(event) => { if (returnFocusId) { event.preventDefault(); document.getElementById(returnFocusId)?.focus(); } }} onEscapeKeyDown={(event) => { if (busy) event.preventDefault(); }} onPointerDownOutside={(event) => { if (busy) event.preventDefault(); }}><div><DialogTitle>{title}</DialogTitle><DialogDescription>{description}</DialogDescription></div>{children}</DialogContent></Dialog>;
}
