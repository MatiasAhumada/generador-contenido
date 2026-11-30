import { Dashboard } from "@/components/studio/dashboard";
import { jobsSchema, projectsSchema } from "@/components/studio/api";
import { requirePageSession } from "@/server/services/page-session";
import { getProjects } from "@/server/services/project.service";
import { jobsForStudio } from "@/server/services/job.service";

export const metadata = { title: "Proyectos" };

export default async function StudioPage() {
  const { studioId } = await requirePageSession();
  const [library, queue] = await Promise.all([getProjects(studioId), jobsForStudio(studioId, undefined, true)]);
  return <Dashboard projects={projectsSchema.parse(library).proyectos} active={jobsSchema.parse(queue).trabajos} />;
}
