import { redirect } from "next/navigation";
import { LockKeyhole } from "lucide-react";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Brand } from "@/components/studio/brand";
import { LoginForm } from "@/components/studio/login-form";
import { ThemeToggle } from "@/components/studio/theme";
import { safeDestination } from "@/server/services/access.service";
import { pageSession } from "@/server/services/page-session";

export const metadata = { title: "Iniciar sesión" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const next = (await searchParams).next;
  const destination = safeDestination(Array.isArray(next) ? next[0] : next);
  if (await pageSession()) redirect(destination);
  return <main className="login-page min-h-dvh">
    <div className="mx-auto flex min-h-dvh w-full max-w-7xl flex-col px-5 sm:px-10 lg:px-16">
      <header className="flex min-h-24 flex-wrap items-center justify-between gap-x-4 gap-y-2 py-4"><Brand href="/login" /><ThemeToggle /></header>
      <section aria-labelledby="login-title" className="flex flex-1 items-center justify-center py-8 sm:py-16">
        <Card className="w-full max-w-md">
          <CardHeader>
            <p className="text-xs font-semibold tracking-[.14em] text-accent-foreground">VIDEO STUDIO</p>
            <CardTitle><h1 id="login-title" className="text-[32px] leading-tight tracking-[-.02em] sm:text-[40px]">Entrá al estudio</h1></CardTitle>
            <CardDescription>Tu espacio para crear, editar y dar forma a la próxima historia.</CardDescription>
          </CardHeader>
          <CardContent><LoginForm destination={destination} /></CardContent>
          <CardFooter><LockKeyhole aria-hidden="true" className="size-4 shrink-0" /><p>Acceso privado de Delta Labs</p></CardFooter>
        </Card>
      </section>
      <footer className="pb-6 text-center text-xs leading-relaxed text-muted-foreground">De la primera idea al último fotograma.</footer>
    </div>
  </main>;
}
