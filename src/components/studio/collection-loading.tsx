import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

const PLACEHOLDERS = ["first", "second", "third"];

export function CollectionLoading({ title }: { title: string }) {
  return <div role="status" aria-busy="true" className="flex flex-col gap-8">
    <h1 className="text-[32px] font-semibold tracking-tight sm:text-[40px]">{title}</h1>
    <p className="sr-only">Cargando {title.toLocaleLowerCase("es")}…</p>
    <Skeleton className="h-12 w-full" />
    <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">{PLACEHOLDERS.map((key) => <Card key={key}>
      <CardHeader><Skeleton className="size-12" /><Skeleton className="mt-4 h-6 w-3/4" /></CardHeader><CardContent><Skeleton className="h-4 w-1/2" /></CardContent>
    </Card>)}</div>
  </div>;
}
