import { redirect } from "next/navigation";

export default async function LegacyLogin({ searchParams }: PageProps<"/v2/login">) {
  const path = (await searchParams).next;
  if (path && !Array.isArray(path)) redirect(`/login?next=${encodeURIComponent(path)}`);
  redirect("/login");
}
