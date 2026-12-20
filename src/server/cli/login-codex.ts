import "dotenv/config";
import { spawnSync } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { z } from "zod";
import { getPrisma } from "@/lib/prisma";
import { studioCodexHome } from "@/server/config/codex";
import { codexCommand, codexEnvironment } from "@/server/providers/codex";

try {
  const username = z.string().trim().min(3).max(32).regex(/^[A-Za-z0-9._-]+$/).parse(process.argv[2] ?? "admin");
  const database = getPrisma();
  let studioId: string;
  try {
    const user = await database.user.findFirst({ where: { username: { equals: username, mode: "insensitive" }, isActive: true }, select: { studio: { select: { id: true } } } });
    if (!user?.studio) throw new Error("El usuario necesita una cuenta activa con estudio. Ejecutá primero pnpm seed.");
    studioId = user.studio.id;
  } finally { await database.$disconnect(); }
  const home = studioCodexHome(studioId);
  await mkdir(home, { recursive: true, mode: 0o700 });
  const executable = codexCommand();
  const result = spawnSync(executable.command, [...executable.args, "-c", 'cli_auth_credentials_store="file"', "login"], { env: codexEnvironment(home), stdio: "inherit", windowsHide: true });
  if (result.error || result.status !== 0) throw new Error("No se pudo conectar Codex. Completá el inicio de sesión con ChatGPT y volvé a comprobarlo en Ajustes.");
  console.log("Sesión de Codex conectada al estudio. Se usan los límites y modelos disponibles de tu plan de ChatGPT.");
} catch (failure) {
  if (failure instanceof Error) console.error(failure.message);
  process.exitCode = 1;
}
