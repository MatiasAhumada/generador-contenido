import type { ComponentProps } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import { cn } from "@/lib/utils";

const buttonVariants = cva("inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-semibold transition-[color,background-color,border-color,box-shadow,translate,scale] duration-200 hover:-translate-y-0.5 active:translate-y-0 active:scale-[.97] disabled:pointer-events-none disabled:opacity-50 motion-reduce:transform-none motion-reduce:translate-y-0 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0", {
  variants: {
    variant: {
      default: "bg-primary text-primary-foreground hover:bg-[var(--primary-hover)]",
      outline: "border border-border bg-card hover:bg-muted",
      ghost: "hover:bg-muted hover:text-foreground",
      secondary: "bg-secondary text-secondary-foreground hover:bg-accent",
      destructive: "bg-destructive/15 text-destructive hover:bg-destructive/25",
      link: "text-accent-foreground hover:underline underline-offset-4",
    },
    size: { default: "min-h-10 px-4", sm: "min-h-9 px-3 text-xs", lg: "min-h-11 px-5", icon: "size-10" },
  },
  defaultVariants: { variant: "default", size: "default" },
});

function Button({ asChild, className, variant, size, ...props }: ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Component = asChild ? Slot.Root : "button";
  return <Component data-slot="button" className={cn(buttonVariants({ variant, size, className }))} {...props} />;
}

export { Button, buttonVariants };
