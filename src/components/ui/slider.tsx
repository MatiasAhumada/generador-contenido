"use client";

import { Slider as Primitive } from "radix-ui";
import { cn } from "@/lib/utils";

export function Slider({ className, ...props }: Primitive.SliderProps) {
  return <Primitive.Root data-slot="slider" className={cn("relative flex min-h-11 w-full touch-none items-center select-none data-[disabled]:opacity-50", className)} {...props}>
    <Primitive.Track className="relative h-2 w-full grow overflow-hidden rounded-full bg-muted"><Primitive.Range className="absolute h-full bg-accent-foreground" /></Primitive.Track>
    <Primitive.Thumb aria-label={props["aria-label"]} aria-labelledby={props["aria-labelledby"]} className="block size-5 rounded-full border border-accent-foreground bg-card shadow-sm focus-visible:outline-ring" />
  </Primitive.Root>;
}
