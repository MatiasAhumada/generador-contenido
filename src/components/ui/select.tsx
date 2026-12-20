"use client";

import { Select as Primitive } from "radix-ui";
import { Check, ChevronDown, ChevronUp } from "lucide-react";
import { cn } from "@/lib/utils";

export const Select = Primitive.Root;
export const SelectValue = Primitive.Value;
export const SelectGroup = Primitive.Group;
export const SelectLabel = Primitive.Label;

export function SelectTrigger({ className, children, ...props }: Primitive.SelectTriggerProps) {
  return <Primitive.Trigger data-slot="select-trigger" className={cn("flex min-h-11 w-full min-w-0 items-center justify-between gap-2 rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/25 disabled:opacity-55 aria-invalid:border-destructive [&>span]:truncate", className)} {...props}>
    {children}<Primitive.Icon asChild><ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" /></Primitive.Icon>
  </Primitive.Trigger>;
}

export function SelectContent({ className, children, ...props }: Primitive.SelectContentProps) {
  return <Primitive.Portal>
    <Primitive.Content data-slot="select-content" position="popper" sideOffset={4} collisionPadding={16} className={cn("relative z-50 max-h-[var(--radix-select-content-available-height)] min-w-[var(--radix-select-trigger-width)] max-w-[calc(100vw-2rem)] overflow-hidden rounded-lg border border-border bg-popover text-popover-foreground shadow-[var(--shadow-dialog)]", className)} {...props}>
      <Primitive.ScrollUpButton className="flex justify-center py-1"><ChevronUp aria-hidden="true" className="size-4" /></Primitive.ScrollUpButton>
      <Primitive.Viewport className="p-1">{children}</Primitive.Viewport>
      <Primitive.ScrollDownButton className="flex justify-center py-1"><ChevronDown aria-hidden="true" className="size-4" /></Primitive.ScrollDownButton>
    </Primitive.Content>
  </Primitive.Portal>;
}

export function SelectItem({ className, children, ...props }: Primitive.SelectItemProps) {
  return <Primitive.Item data-slot="select-item" className={cn("relative flex min-h-11 cursor-default items-center rounded-md py-2 pr-9 pl-3 text-sm break-words whitespace-normal outline-none select-none [overflow-wrap:anywhere] focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50 [&>span]:min-w-0", className)} {...props}>
    <Primitive.ItemText>{children}</Primitive.ItemText>
    <Primitive.ItemIndicator className="absolute right-3"><Check aria-hidden="true" className="size-4" /></Primitive.ItemIndicator>
  </Primitive.Item>;
}
