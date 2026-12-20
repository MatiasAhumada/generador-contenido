import { isAbsolute, resolve } from "node:path";
import { z } from "zod";
import { studioProviders } from "./worker";

export function studioCodexHome(studioId: string): string {
  const id = z.string().regex(/^[A-Za-z0-9_-]+$/).parse(studioId);
  const configured = studioProviders(studioId).codexHome;
  if (configured) return configured;
  let root = resolve(process.cwd(), ".local", "codex");
  if (process.env.STUDIO_CODEX_HOME_ROOT) root = z.string().refine(isAbsolute).parse(process.env.STUDIO_CODEX_HOME_ROOT);
  return resolve(root, id);
}
