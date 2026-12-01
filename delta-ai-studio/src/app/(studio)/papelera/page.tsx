import { TrashList } from "@/components/studio/trash";
import { z } from "zod";
import { projectSchema } from "@/components/studio/api";
import { requirePageSession } from "@/server/services/page-session";
import { getTrash } from "@/server/services/project.service";

export const metadata = { title: "Papelera" };

const trashSchema = z.object({ papelera: z.array(projectSchema.extend({ carpeta: z.string(), apartado: z.coerce.date().transform((date) => date.toISOString()) })) });

export default async function TrashPage() {
  const { studioId } = await requirePageSession("/papelera");
  return <TrashList initial={trashSchema.parse(await getTrash(studioId)).papelera} />;
}
