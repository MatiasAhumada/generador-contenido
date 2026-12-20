import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

const fieldClass = "w-full min-w-0 rounded-md border border-input bg-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/25 disabled:opacity-55 aria-invalid:border-destructive";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input data-slot="input" className={cn(fieldClass, "h-11 px-3 text-base sm:text-sm", className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea data-slot="textarea" className={cn(fieldClass, "min-h-24 resize-y px-3 py-2.5 text-base sm:text-sm", className)} {...props} />;
}

export function NativeSelect({ className, ...props }: ComponentProps<"select">) {
  return <select data-slot="native-select" className={cn(fieldClass, "h-11 px-3 text-base sm:text-sm", className)} {...props} />;
}
