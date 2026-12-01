import Image from "next/image";
import { redirect } from "next/navigation";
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
  return <main className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,.92fr)]">
    <div className="flex min-h-dvh min-w-0 flex-col px-5 py-5 sm:px-10">
      <header className="flex items-center justify-between"><Brand href="/login" /><ThemeToggle /></header>
      <section className="mx-auto my-auto flex w-full max-w-sm flex-col gap-8 py-14">
        <div>
          <h1 className="text-3xl font-extrabold tracking-[-.055em] sm:text-[42px]">Entrá al estudio</h1>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">Accedé a tus proyectos, guiones y exportaciones.</p>
        </div>
        <LoginForm destination={destination} />
      </section>
    </div>
    <aside className="relative m-3 hidden min-h-[calc(100dvh-1.5rem)] overflow-hidden rounded-2xl bg-[#201432] lg:block" aria-hidden="true">
      <Image src="/studio-media/studio-cover.webp" alt="" fill priority sizes="50vw" className="object-cover object-[66%_center]" />
      <div className="absolute inset-0 bg-linear-to-t from-[#12101f]/90 via-transparent to-transparent" />
      <div className="absolute right-10 bottom-12 left-10 text-white xl:left-14"><span className="display text-5xl font-extrabold tracking-[-.075em] xl:text-[65px]">Delta Video Studio</span></div>
    </aside>
  </main>;
}
