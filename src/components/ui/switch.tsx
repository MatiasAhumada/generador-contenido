"use client";

import type { ComponentProps } from "react";
import { Switch as SwitchPrimitive } from "radix-ui";
import { cn } from "@/lib/utils";

export function Switch({ className, ...props }: ComponentProps<"button"> & SwitchPrimitive.SwitchProps) {
  return <SwitchPrimitive.Root data-slot="switch"
    className={cn("peer relative inline-flex size-[var(--control-size)] shrink-0 cursor-pointer items-center rounded-full before:absolute before:inset-x-0 before:h-6 before:rounded-full before:transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:before:bg-primary data-[state=unchecked]:before:bg-switch-track", className)} {...props}>
    <SwitchPrimitive.Thumb data-slot="switch-thumb" className="pointer-events-none relative block size-5 rounded-full bg-primary-foreground shadow-sm transition-transform data-[state=checked]:translate-x-[22px] data-[state=unchecked]:translate-x-0.5" />
  </SwitchPrimitive.Root>;
}
