import { JobsList } from "@/components/studio/jobs-list";
import { jobsSchema } from "@/components/studio/api";
import { jobsForStudio } from "@/server/services/job.service";
import { requirePageSession } from "@/server/services/page-session";
import { getProjects } from "@/server/services/project.service";
import { providerMode } from "@/server/config/worker";

export const metadata = { title: "Trabajos" };

export default async function JobsPage() {
  const { studioId } = await requirePageSession("/trabajos");
  const [queue, library] = await Promise.all([jobsForStudio(studioId), getProjects(studioId)]);
  return <JobsList initial={jobsSchema.parse(queue).trabajos} names={Object.fromEntries(library.proyectos.map((item) => [item.id, item.nombre]))} simulated={providerMode() === "fixture"} />;
}
