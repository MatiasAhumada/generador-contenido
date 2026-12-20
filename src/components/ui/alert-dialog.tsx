"use client";

import { AlertDialog as Primitive } from "radix-ui";
import { cn } from "@/lib/utils";

export const AlertDialog = Primitive.Root;
export const AlertDialogTrigger = Primitive.Trigger;
export const AlertDialogCancel = Primitive.Cancel;

export function AlertDialogContent({ className, children, ...props }: Primitive.AlertDialogContentProps) {
  return <Primitive.Portal>
    <Primitive.Overlay className="fixed inset-0 z-50 bg-overlay backdrop-blur-sm" />
    <Primitive.Content data-slot="alert-dialog-content" className={cn("fixed top-1/2 left-1/2 z-50 grid max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md -translate-1/2 gap-6 overflow-y-auto rounded-xl border border-border bg-card p-6 shadow-[var(--shadow-dialog)]", className)} {...props}>{children}</Primitive.Content>
  </Primitive.Portal>;
}

export function AlertDialogTitle({ className, ...props }: Primitive.AlertDialogTitleProps) {
  return <Primitive.Title className={cn("font-heading text-xl font-semibold", className)} {...props} />;
}

export function AlertDialogDescription({ className, ...props }: Primitive.AlertDialogDescriptionProps) {
  return <Primitive.Description className={cn("text-sm leading-relaxed text-muted-foreground", className)} {...props} />;
}
