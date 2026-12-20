"use client";

import { Tabs as Primitive } from "radix-ui";
import { cn } from "@/lib/utils";

export const Tabs = Primitive.Root;

export function TabsList({ className, ...props }: Primitive.TabsListProps) {
  return <Primitive.List data-slot="tabs-list" className={cn("grid grid-cols-5 gap-1 rounded-lg border border-border bg-card p-1", className)} {...props} />;
}

export function TabsTrigger({ className, ...props }: Primitive.TabsTriggerProps) {
  return <Primitive.Trigger data-slot="tabs-trigger" className={cn("flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 rounded-md px-1 py-2 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted focus-visible:outline-ring data-[state=active]:bg-accent data-[state=active]:text-accent-foreground disabled:opacity-50 sm:min-h-12 sm:flex-row sm:gap-2 sm:px-3 sm:text-sm [&_svg]:size-4 [&_svg]:shrink-0", className)} {...props} />;
}

export function TabsContent({ className, ...props }: Primitive.TabsContentProps) {
  return <Primitive.Content data-slot="tabs-content" className={cn("min-w-0 rounded-md focus-visible:outline-ring", className)} {...props} />;
}
