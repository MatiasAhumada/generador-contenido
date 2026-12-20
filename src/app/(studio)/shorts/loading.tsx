import { Spinner } from "@/components/ui/feedback";

export default function Loading() {
  return <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Spinner />Abriendo Short Studio…</p>;
}
