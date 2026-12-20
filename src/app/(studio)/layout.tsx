import type { ReactNode } from "react";
import { StudioShell } from "@/components/studio/shell";
import { pageSession } from "@/server/services/page-session";

export default async function StudioLayout({ children }: { children: ReactNode }) {
  const session = await pageSession();
  return session ? <StudioShell name={session.user.displayName || session.user.username}>{children}</StudioShell> : children;
}
