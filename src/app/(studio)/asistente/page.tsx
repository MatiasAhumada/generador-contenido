import { StudioAssistant } from "@/components/studio/assistant";
import { conversationSchema, projectsSchema } from "@/components/studio/api";
import { chatId, viewChat } from "@/server/services/assistant.service";
import { pageResource, requirePageSession } from "@/server/services/page-session";
import { getProjects } from "@/server/services/project.service";
import { providerMode } from "@/server/config/worker";

export const metadata = { title: "Asistente" };

export default async function AssistantPage({ searchParams }: PageProps<"/asistente">) {
  const { charla, proyecto } = await searchParams;
  const key = chatId.safeParse(charla);
  const { studioId } = await requirePageSession(key.success ? `/asistente?charla=${key.data}` : "/asistente");
  const [library, conversation] = await Promise.all([getProjects(studioId), key.success ? pageResource(() => viewChat(studioId, key.data)) : undefined]);
  const projects = projectsSchema.parse(library).proyectos;
  const selected = projects.find((item) => item.id === proyecto)?.id ?? "";
  return <StudioAssistant projects={projects} initial={conversation && conversationSchema.parse(conversation)} selected={selected} simulated={providerMode() === "fixture"} />;
}
