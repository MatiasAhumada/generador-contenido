import type { ComponentProps } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const cardVariants = cva("flex flex-col gap-8 rounded-xl border border-border bg-card py-6 text-card-foreground sm:py-8", {
  variants: { variant: {
    default: "shadow-[var(--shadow)]",
    panel: "shadow-none",
    interactive: "transition-[border-color,box-shadow] hover:border-ring/60 hover:shadow-[var(--shadow)] focus-within:border-ring",
  } }, defaultVariants: { variant: "default" },
});

export function Card({ className, variant, ...props }: ComponentProps<"div"> & VariantProps<typeof cardVariants>) {
  return <div data-slot="card" className={cn(cardVariants({ variant, className }))} {...props} />;
}

export function CardHeader({ className, ...props }: ComponentProps<"div">) {
  return <div data-slot="card-header" className={cn("flex flex-col gap-3 px-6 sm:px-8", className)} {...props} />;
}

export function CardTitle({ className, ...props }: ComponentProps<"div">) {
  return <div data-slot="card-title" className={cn("font-heading font-semibold", className)} {...props} />;
}

export function CardDescription({ className, ...props }: ComponentProps<"p">) {
  return <p data-slot="card-description" className={cn("text-sm leading-relaxed text-muted-foreground", className)} {...props} />;
}

export function CardContent({ className, ...props }: ComponentProps<"div">) {
  return <div data-slot="card-content" className={cn("px-6 sm:px-8", className)} {...props} />;
}

export function CardFooter({ className, ...props }: ComponentProps<"div">) {
  return <div data-slot="card-footer" className={cn("flex items-center gap-2 border-t border-border px-6 pt-6 text-xs text-muted-foreground sm:px-8", className)} {...props} />;
}
