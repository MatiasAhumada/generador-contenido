"use client";

import type { ComponentProps } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
import { Input } from "./input";

export function InputGroup({ className, ...props }: ComponentProps<"div">) {
  return <div role="group" data-slot="input-group" className={cn("group/input-group flex min-h-12 w-full min-w-0 items-center rounded-md border border-input bg-background transition-colors focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/25 has-[[aria-invalid=true]]:border-destructive has-[:disabled]:opacity-55", className)} {...props} />;
}

const addonVariants = cva("flex shrink-0 items-center justify-center text-muted-foreground", {
  variants: { align: { "inline-start": "order-first pl-3", "inline-end": "order-last pr-1" } },
  defaultVariants: { align: "inline-start" },
});

export function InputGroupAddon({ align, className, ...props }: ComponentProps<"div"> & VariantProps<typeof addonVariants>) {
  return <div data-slot="input-group-addon" className={cn(addonVariants({ align }), className)} {...props} />;
}

export function InputGroupInput({ className, ...props }: ComponentProps<"input">) {
  return <Input data-slot="input-group-control" className={cn("h-12 flex-1 border-0 bg-transparent focus-visible:ring-0", className)} {...props} />;
}
