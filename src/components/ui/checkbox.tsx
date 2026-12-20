"use client";

import { Checkbox as Primitive } from "radix-ui";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

export function Checkbox({ className, ...props }: Primitive.CheckboxProps) {
  return <Primitive.Root data-slot="checkbox" className={cn("peer relative grid size-5 after:absolute after:size-[var(--control-size)] shrink-0 place-items-center rounded-sm border border-input bg-background text-primary-foreground focus-visible:outline-ring disabled:opacity-50 data-[state=checked]:border-primary data-[state=checked]:bg-primary", className)} {...props}>
    <Primitive.Indicator><Check aria-hidden="true" className="size-4" /></Primitive.Indicator>
  </Primitive.Root>;
}
