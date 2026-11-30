import { cache } from "react";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { ApiError } from "@/server/errors/api-error";
import { authenticatedStudio, safeDestination } from "./access.service";

export const pageSession = cache(async () => {
  const cookie = (await headers()).get("cookie");
  try {
    return await authenticatedStudio(new Request("http://localhost", { headers: { cookie: cookie ?? "" } }), false);
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
});

export async function requirePageSession(destination = "/studio") {
  const session = await pageSession();
  if (!session) redirect(`/login?next=${encodeURIComponent(safeDestination(destination))}`);
  return session;
}

export async function pageResource<T>(read: () => Promise<T>) {
  try { return await read(); }
  catch (error) { if (error instanceof ApiError && error.status === 404) notFound(); throw error; }
}
