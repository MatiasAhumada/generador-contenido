"use client";

import type { ComponentProps } from "react";
import { Dialog as Primitive } from "radix-ui";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "./button";
import { motion } from "framer-motion";

export const Dialog = Primitive.Root;
export const DialogTrigger = Primitive.Trigger;
export const DialogClose = Primitive.Close;

export function DialogContent({ className, children, closeDisabled, ...props }: ComponentProps<typeof Primitive.Content> & { closeDisabled?: boolean }) {
  return <Primitive.Portal>
    <Primitive.Overlay className="fixed inset-0 z-50 bg-overlay backdrop-blur-sm data-[state=open]:animate-in data-[state=open]:fade-in-0" />
    <Primitive.Content asChild {...props}><motion.div initial={{ opacity: 0, y: 12, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.2 }} className={cn("fixed top-1/2 left-1/2 z-50 grid grid-cols-1 max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg -translate-1/2 gap-5 overflow-y-auto rounded-2xl border border-border bg-card p-4 shadow-[var(--shadow-dialog)] sm:p-7", className)}>
      <Primitive.Close asChild><Button aria-label="Cerrar" type="button" variant="ghost" size="icon" disabled={closeDisabled} className="absolute top-3 right-3"><X /></Button></Primitive.Close>
      {children}
    </motion.div></Primitive.Content>
  </Primitive.Portal>;
}

export function DialogTitle({ className, ...props }: ComponentProps<typeof Primitive.Title>) {
  return <Primitive.Title className={cn("display pr-12 text-xl font-extrabold", className)} {...props} />;
}

export function DialogDescription({ className, ...props }: ComponentProps<typeof Primitive.Description>) {
  return <Primitive.Description className={cn("mt-2 pr-6 text-sm text-muted-foreground", className)} {...props} />;
}
