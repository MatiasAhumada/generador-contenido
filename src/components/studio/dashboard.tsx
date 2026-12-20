"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Clapperboard, Film, Search } from "lucide-react";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge, Empty } from "@/components/ui/feedback";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { displayDate, idPath, type StudioJob, type StudioProject } from "./api";
import { JobStatus } from "./job-monitor";
import { NewProject } from "./new-project";

function ProjectCard({ project, job }: { project: StudioProject; job?: StudioJob }) {
  return <Card variant="interactive" className="group h-full gap-0 py-0 sm:py-0">
    <Link href={`/proyecto/${idPath(project.id)}`} aria-label={`Abrir ${project.nombre}`} className="flex h-full min-w-0 flex-col rounded-xl">
      <CardHeader className="gap-5 py-6">
        <div className="flex items-center justify-between gap-3"><span className="grid size-12 place-items-center rounded-lg bg-muted text-muted-foreground"><Clapperboard aria-hidden="true" className="size-6" /></span><ArrowUpRight aria-hidden="true" className="size-5 text-muted-foreground group-hover:text-accent-foreground" /></div>
        <CardTitle><h2 className="line-clamp-2 break-words text-lg [overflow-wrap:anywhere]" title={project.nombre}>{project.nombre}</h2></CardTitle>
      </CardHeader>
      <CardContent className="mt-auto pb-6"><p className="text-xs leading-relaxed text-muted-foreground">Editado el {displayDate(project.actualizado)}</p></CardContent>
      <CardFooter className="justify-between gap-3 py-4">
        {job ? <JobStatus job={job} /> : <Badge>{project.video_light ? "Con estilo" : "Proyecto"}</Badge>}
        <span className="text-xs font-medium text-accent-foreground">Abrir proyecto</span>
      </CardFooter>
    </Link>
  </Card>;
}

export function Dashboard({ projects, active }: { projects: StudioProject[]; active: StudioJob[] }) {
  const [search, setSearch] = useState("");
  const [order, setOrder] = useState("recent");
  const query = search.trim().toLocaleLowerCase("es");
  const filtered = projects.filter((project) => project.nombre.toLocaleLowerCase("es").includes(query));
  if (order === "name") filtered.sort((first, second) => first.nombre.localeCompare(second.nombre, "es"));
  const jobs = new Map(active.map((job) => [job.proyecto, job]));

  return <div className="flex min-w-0 flex-col gap-8">
    <header className="flex flex-col items-start justify-between gap-6 sm:flex-row sm:items-center">
      <div className="flex flex-col gap-3"><p className="text-xs font-semibold tracking-[.12em] text-muted-foreground">VIDEO STUDIO</p><h1 className="text-[32px] font-semibold leading-tight tracking-[-.02em] sm:text-[40px]">Proyectos</h1><p className="max-w-lg text-sm leading-relaxed text-muted-foreground">Tus historias, en un solo lugar. Elegí una para continuar o empezá un proyecto nuevo.</p></div>
      <NewProject />
    </header>
    {active.length > 0 && <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-border bg-card p-4">
      <p className="text-sm"><span className="font-semibold">{active.length} trabajos activos.</span> <span className="text-muted-foreground">Seguí la producción de tus videos.</span></p><Button asChild variant="outline"><Link href="/trabajos">Ver trabajos</Link></Button>
    </div>}
    <section aria-label="Biblioteca de proyectos" className="flex min-w-0 flex-col gap-6">
      <div className="flex flex-col gap-4 border-y border-border py-5 sm:flex-row sm:items-center sm:justify-between">
        <p role="status" className="shrink-0 text-sm text-muted-foreground">{filtered.length} de {projects.length} proyectos</p>
        <div className="flex min-w-0 flex-col gap-3 min-[380px]:flex-row sm:w-full sm:max-w-md">
          <InputGroup className="min-h-11"><InputGroupAddon><Search aria-hidden="true" className="size-4" /></InputGroupAddon><InputGroupInput aria-label="Buscar proyectos" placeholder="Buscar proyectos" value={search} onChange={(event) => setSearch(event.target.value)} className="h-11" /></InputGroup>
          <Select value={order} onValueChange={setOrder}><SelectTrigger aria-label="Ordenar proyectos" className="min-[380px]:w-32 min-[380px]:shrink-0"><SelectValue /></SelectTrigger><SelectContent><SelectGroup><SelectItem value="recent">Recientes</SelectItem><SelectItem value="name">Nombre</SelectItem></SelectGroup></SelectContent></Select>
        </div>
      </div>
      {filtered.length ? <div className="grid min-w-0 grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3">
        {filtered.map((project) => <ProjectCard key={project.id} project={project} job={jobs.get(project.id)} />)}
      </div> : <Empty icon={<Film />} title={query ? "No hay coincidencias" : "Todavía no hay proyectos"} hint={query ? "Probá con otro nombre o limpiá la búsqueda." : "Elegí Nuevo proyecto para transformar tu primera idea en un video."}>
        {query && <Button type="button" variant="outline" onClick={() => setSearch("")}>Limpiar búsqueda</Button>}
      </Empty>}
    </section>
  </div>;
}
