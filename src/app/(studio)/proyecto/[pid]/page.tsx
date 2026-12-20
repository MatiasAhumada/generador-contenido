import { notFound } from "next/navigation";
import { costSchema, detailSchema } from "@/components/studio/api";
import { ProjectEditor } from "@/components/studio/project-editor";
import { editorTab } from "@/constants/studio-tabs.constant";
import { slugSchema } from "@/server/domain/project-input";
import { projectCosts } from "@/server/services/accounting.service";
import { pageResource, requirePageSession } from "@/server/services/page-session";
import { getProject } from "@/server/services/project.service";
import { providerMode } from "@/server/config/worker";

export const metadata = { title: "Editor" };

export default async function EditorPage({ params, searchParams }: PageProps<"/proyecto/[pid]">) {
  const result = slugSchema.safeParse((await params).pid);
  if (!result.success) notFound();
  const pid = result.data;
  const { tab } = await searchParams;
  const selected = editorTab(Array.isArray(tab) ? tab[0] : tab);
  const { studioId } = await requirePageSession(`/proyecto/${pid}${selected === "material" ? "" : `?tab=${selected}`}`);
  const [detail, cost] = await pageResource(() => Promise.all([getProject(studioId, pid), projectCosts(studioId, pid)]));
  return <ProjectEditor key={pid} initial={detailSchema.parse(detail)} initialCost={costSchema.parse(cost)} simulated={providerMode() === "fixture"} />;
}
