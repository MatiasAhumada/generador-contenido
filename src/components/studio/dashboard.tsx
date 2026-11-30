"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { ArrowRight, ArrowUpRight, Clapperboard, Film, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Badge, Empty } from "@/components/ui/feedback";
import { displayDate, idPath, type StudioJob, type StudioProject } from "./api";
import { JobStatus } from "./job-monitor";
import { NewProject } from "./new-project";

function Card({ project, job, index }: { project: StudioProject; job?: StudioJob; index: number }) {
  return <Link className="surface group block overflow-hidden transition-[border-color,transform] hover:-translate-y-0.5 hover:border-ring/60" href={`/proyecto/${idPath(project.id)}`}>
    <div className="project-cover" data-tone={index % 4}>
      <div className="grid size-13 place-items-center rounded-xl border border-white/17 bg-white/10 shadow-lg"><Clapperboard strokeWidth={1.35} className="size-6" /></div>
      <span aria-hidden className="absolute top-3 right-3 grid size-7 place-items-center rounded-md bg-black/25 text-white"><ArrowUpRight className="size-3.5" /></span>
    </div>
    <div className="flex min-w-0 flex-col gap-2 px-4 py-3.5">
      <h3 className="truncate text-[15px] font-extrabold group-hover:text-accent-foreground" title={project.nombre}>{project.nombre}</h3>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">{displayDate(project.actualizado)}</p>
        {job ? <JobStatus job={job} /> : project.video_light && <Badge className="bg-muted text-muted-foreground">Con estilo</Badge>}
      </div>
    </div>
  </Link>;
}

export function Dashboard({ projects, active }: { projects: StudioProject[]; active: StudioJob[] }) {
  const [search, setSearch] = useState("");
  const [order, setOrder] = useState("recent");
  const query = search.trim().toLocaleLowerCase("es");
  const filtered = projects.filter((project) => project.nombre.toLocaleLowerCase("es").includes(query));
  if (order === "name") filtered.sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));

  return <div className="flex flex-col gap-8 lg:gap-10">
    <section className="hero-banner flex items-end shadow-[var(--shadow)]" aria-labelledby="studio-title">
      <Image src="/studio-media/studio-cover.webp" alt="" fill priority sizes="(max-width: 1024px) 100vw, 80vw" className="-z-10 object-cover object-[65%_48%]" />
      <div className="relative flex w-full max-w-xl flex-col items-start gap-5 px-6 py-8 sm:px-9 sm:py-9 lg:px-11 lg:py-10">
        <h1 id="studio-title" className="text-[clamp(2.15rem,5vw,4rem)] leading-[1.01] font-extrabold tracking-[-.07em]">Estudio de <span className="text-[#d0b8ff]">video</span></h1>
        <p className="max-w-sm text-sm leading-relaxed text-[#e3ddee] sm:text-base">Creá proyectos y seguí cada etapa, desde el guion hasta el MP4.</p>
        <div className="flex flex-wrap items-center gap-2.5">
          <NewProject />
          <Link href="/estilos" className="inline-flex min-h-11 items-center gap-2 rounded-md border border-white/23 bg-white/8 px-4 text-sm font-semibold text-white transition-colors hover:bg-white/16">Ver estilos<ArrowRight className="size-4" /></Link>
        </div>
      </div>
    </section>
    <section className="min-w-0" aria-labelledby="projects-heading">
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2.5"><h2 id="projects-heading" className="text-[25px] font-extrabold tracking-[-.055em]">Proyectos</h2><Badge className="bg-muted text-muted-foreground">{projects.length}</Badge></div>
        <div className="flex min-w-0 items-center gap-2">
          <div className="relative min-w-0 flex-1 sm:w-50"><Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" /><Input aria-label="Buscar proyectos" value={search} placeholder="Buscar proyectos" onChange={(event) => setSearch(event.target.value)} className="pl-9" /></div>
          <NativeSelect aria-label="Ordenar proyectos" value={order} onChange={(event) => setOrder(event.target.value)} className="w-auto max-w-34"><option value="recent">Recientes</option><option value="name">Nombre</option></NativeSelect>
        </div>
      </div>
      {filtered.length ? <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {filtered.map((project, index) => <Card key={project.id} project={project} index={index} job={active.find((job) => job.proyecto === project.id)} />)}
      </div> : <Empty icon={<Film />} title={search ? "No hay coincidencias" : "Todavía no hay proyectos"} hint={search ? "Probá con otro nombre." : "Creá un proyecto para empezar."} />}
    </section>
    {active.length > 0 && <section className="surface flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
      <div><h2 className="font-extrabold">Trabajos activos</h2><p className="text-sm text-muted-foreground">{active.length} en cola o en ejecución.</p></div>
      <Button asChild variant="outline" size="sm"><Link href="/trabajos">Abrir cola<ArrowRight data-icon="inline-end" /></Link></Button>
    </section>}
  </div>;
}
