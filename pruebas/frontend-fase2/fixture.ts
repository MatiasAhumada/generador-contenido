import { getPrisma } from "@/lib/prisma";
import { readDatabaseUrl } from "@/server/config/environment";
import { createProject, getProjects } from "@/server/services/project.service";
import { ensureQaAccount } from "../fixtures/account";

const CYCLE_ACCOUNT = { username: "qa-cycle", displayName: "Recorrido de proyectos QA", password: "clave sintética ciclo Nº2!" };
const LIBRARY_ACCOUNT = { username: "qa-library", displayName: "Biblioteca de prueba QA", password: "clave sintética biblioteca Nº2!" };
const LIBRARY_SIZE = 18;

export async function prepareLibrary(): Promise<void> {
  const connection = new URL(readDatabaseUrl(process.env.DATABASE_URL));
  if (!["localhost", "127.0.0.1", "[::1]"].includes(connection.hostname) || !/^\/delta_frontend_qa(?:_[a-z0-9_]+)?$/.test(connection.pathname) || process.env.STUDIO_PROVIDER_MODE !== "fixture") {
    throw new Error("Usá exclusivamente la base local de QA con proveedores simulados.");
  }
  const database = getPrisma();
  try {
    await ensureQaAccount(CYCLE_ACCOUNT);
    const studio = await ensureQaAccount(LIBRARY_ACCOUNT);
    const existing = new Set((await getProjects(studio.id)).proyectos.map((project) => project.nombre));
    for (let index = 1; index <= LIBRARY_SIZE; index++) {
      let name = `Bitácora de producción ${String(index).padStart(2, "0")} · Historias de un taller de barrio`;
      if (index === 1) name = `NombreExtenso${"SinSeparaciones".repeat(10)}`.slice(0, 120);
      if (existing.has(name)) continue;
      await createProject(studio.id, { nombre: name, material: "Material sintético para revisar la biblioteca y su navegación.", duracion_objetivo_s: 30, formato: "vertical" });
    }
    console.log(JSON.stringify({ cuentaRecorrido: CYCLE_ACCOUNT.username, cuentaBiblioteca: LIBRARY_ACCOUNT.username, proyectosBiblioteca: (await getProjects(studio.id)).proyectos.length }));
  } finally {
    await database.$disconnect();
  }
}
