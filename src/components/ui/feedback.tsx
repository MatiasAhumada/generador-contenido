import type { ReactNode } from "react";
import { AlertCircle, LoaderCircle } from "lucide-react";
import { cn } from "@/lib/utils";

export function Alert({ children, tone = "error" }: { children: ReactNode; tone?: "error" | "success" | "info" }) {
  const accent = { error: "border-destructive/30 text-destructive bg-danger-surface", success: "border-success/30 text-success bg-success-surface",
    info: "border-border text-muted-foreground bg-muted" }[tone];
  return <div role={tone === "error" ? "alert" : "status"} data-slot="alert" className={cn("flex items-start gap-2 rounded-md border px-3 py-2.5 text-sm", accent)}>
    {tone === "error" && <AlertCircle className="mt-0.5 size-4 shrink-0" />}<div className="min-w-0 break-words">{children}</div>
  </div>;
}

export function Spinner() { return <LoaderCircle aria-hidden="true" data-icon="inline-start" className="size-4 animate-spin" />; }

export function Progress({ value, label }: { value: number; label: string }) {
  return <progress aria-label={label} value={Math.round(value * 100)} max={100} className="w-full overflow-hidden rounded-full [&::-moz-progress-bar]:bg-accent-foreground [&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-value]:bg-accent-foreground h-2" />;
}

export function Badge({ children, className }: { children: ReactNode; className?: string }) {
  return <span data-slot="badge" className={cn("inline-flex max-w-full items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-semibold leading-normal", className)}>{children}</span>;
}

export function Empty({ icon, title, hint, children }: { icon: ReactNode; title: string; hint?: string; children?: ReactNode }) {
  return <div className="grid min-h-50 place-items-center rounded-xl border border-dashed p-6 text-center">
    <div className="flex max-w-85 flex-col items-center gap-2">
      <div className="mb-1 grid size-11 place-items-center rounded-lg bg-muted text-muted-foreground [&_svg]:size-5">{icon}</div>
      <h3 className="font-bold">{title}</h3>
      {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
      {children && <div className="mt-2">{children}</div>}
    </div>
  </div>;
}
