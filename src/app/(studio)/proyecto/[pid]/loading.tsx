import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return <div role="status" aria-busy="true" className="grid min-w-0 gap-8">
    <h1 className="text-2xl font-semibold">Cargando proyecto…</h1>
    <Skeleton className="h-16 w-full" />
    <div className="editor-section-grid">{["content", "settings"].map((panel) => <Card key={panel} variant="panel"><CardHeader><Skeleton className="h-6 w-1/2" /></CardHeader><CardContent><Skeleton className="h-64 w-full" /></CardContent></Card>)}</div>
  </div>;
}
