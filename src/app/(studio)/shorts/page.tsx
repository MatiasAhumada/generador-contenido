import { ShortStudio } from "@/components/studio/short-studio";
import { requirePageSession } from "@/server/services/page-session";
import { shortsForStudio } from "@/server/services/short.service";
import { providerMode } from "@/server/config/worker";
import { slugSchema } from "@/server/domain/project-input";

export const metadata = { title: "Short Studio" };

export default async function ShortsPage({ searchParams }: PageProps<"/shorts">) {
  const query = await searchParams;
  const requested = slugSchema.safeParse(query.proyecto).data;
  let destination = "/shorts";
  if (requested) destination += `?proyecto=${encodeURIComponent(requested)}`;
  const { studioId } = await requirePageSession(destination);
  const library = await shortsForStudio(studioId, 0, requested);
  const selected = library.shorts.find((short) => short.id === requested);
  return <ShortStudio initial={library.shorts} nextPage={library.siguiente} selectedId={selected?.id} simulated={providerMode() === "fixture"} />;
}
