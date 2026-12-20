"use client";

import { Dialog as Primitive } from "radix-ui";
import { X } from "lucide-react";
import { Button } from "./button";
import { cn } from "@/lib/utils";

export const Sheet = Primitive.Root;
export const SheetTrigger = Primitive.Trigger;
export const SheetTitle = Primitive.Title;
export const SheetDescription = Primitive.Description;

export function SheetContent({ className, children, ...props }: Primitive.DialogContentProps) {
  return <Primitive.Portal>
    <Primitive.Overlay className="fixed inset-0 z-50 bg-overlay backdrop-blur-sm data-[state=open]:animate-in data-[state=open]:fade-in-0" />
    <Primitive.Content data-slot="sheet-content" className={cn("fixed inset-y-0 left-0 z-50 flex w-[min(21rem,calc(100%-2rem))] flex-col gap-8 overflow-y-auto border-r border-border bg-card p-6 shadow-[var(--shadow-dialog)] duration-200 data-[state=open]:animate-in data-[state=open]:slide-in-from-left", className)} {...props}>
      <Primitive.Close asChild><Button type="button" variant="ghost" size="icon" className="absolute top-4 right-4" aria-label="Cerrar menú"><X /></Button></Primitive.Close>
      {children}
    </Primitive.Content>
  </Primitive.Portal>;
}
