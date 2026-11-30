import { notFound, redirect } from "next/navigation";
import { stepKeySchema } from "@/constants/pipeline.constant";
import { editorTab } from "@/constants/studio-tabs.constant";
import { slugSchema } from "@/server/domain/project-input";

export default async function LegacyStepPage({ params }: PageProps<"/proyecto/[pid]/paso/[paso]">) {
  const { pid, paso } = await params;
  if (!slugSchema.safeParse(pid).success || !stepKeySchema.safeParse(paso).success) notFound();
  redirect(`/proyecto/${pid}?tab=${editorTab(paso)}`);
}
