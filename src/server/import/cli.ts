import "dotenv/config";
import { parseArgs } from "node:util";
import { z } from "zod";
import { getPrisma } from "@/lib/prisma";
import { readDatabaseUrl } from "@/server/config/environment";
import { applyInventory, detectTargetCollisions } from "@/server/repository/legacy-import.repository";
import { mediaRoot } from "@/server/storage/media";
import { inventory, type ImportPlan } from "./source";

const loopback = ["127.0.0.1", "localhost", "[::1]"];

function assertDevelopmentDatabase(): void {
  const url = new URL(readDatabaseUrl(process.env.DATABASE_URL));
  const expected = z.string().min(1).parse(process.env.STUDIO_IMPORT_DATABASE);
  if (!loopback.includes(url.hostname) || decodeURIComponent(url.pathname.slice(1)) !== expected ||
      ["postgres", "template0", "template1"].includes(expected)) {
    throw new Error("Destino de desarrollo inválido.");
  }
}

function counts(plan: ImportPlan) {
  const projects = plan.studios.flatMap((studio) => studio.projects);
  const steps = projects.flatMap((project) => project.steps);
  const presets = plan.studios.flatMap((studio) => studio.presets);
  const recipes = plan.studios.flatMap((studio) => studio.recipes);
  return {
    cuentas: plan.access.users.length, estudios: plan.studios.length, proyectos: projects.length,
    papelera: projects.filter((project) => project.trashedAt).length, estilos: presets.length,
    recetas: recipes.length, versiones: steps.flatMap((step) => step.versions).length,
    recursos: [...projects, ...presets].flatMap((item) => item.files).length,
  };
}

async function main(): Promise<void> {
  const { values } = parseArgs({ options: {
    source: { type: "string" }, "dry-run": { type: "boolean" }, apply: { type: "boolean" },
    "check-target": { type: "boolean" },
  } });
  if (!values.source || (values["dry-run"] && values.apply)) {
    throw new Error("Uso: pnpm db:import-legacy --source <manifest.json> [--dry-run | --apply]");
  }
  const plan = await inventory(values.source);
  const requiresDatabase = values.apply || values["check-target"];
  let databaseOpened = false;
  try {
    if (requiresDatabase && !plan.report.errors.length) {
      assertDevelopmentDatabase();
      databaseOpened = true;
      const collisions = await detectTargetCollisions(plan);
      plan.report.collisions += collisions.length;
      plan.report.errors.push(...collisions);
    }
    let mode = "dry-run";
    if (values.apply) mode = "apply";
    console.log(JSON.stringify({ modo: mode, ...counts(plan), ...plan.report }, null, 2));
    if (plan.report.errors.length) {
      process.exitCode = 1;
      return;
    }
    if (!values.apply) return;
    mediaRoot();
    const result = await applyInventory(plan);
    console.log(JSON.stringify({ aplicado: result }));
  } finally {
    if (databaseOpened) await getPrisma().$disconnect();
  }
}

main().catch(() => {
  console.error("Falló la importación. Revisá los formatos y las rutas de la copia, el destino y posibles colisiones. El informe no incluye credenciales.");
  process.exitCode = 1;
});
