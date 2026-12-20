import { ACTIVE_STATES } from "@/constants/jobs.constant";
import { getPrisma } from "@/lib/prisma";

export async function touchWorker(id: string, mode: string) {
  const db = getPrisma();
  await db.$executeRaw`INSERT INTO "WorkerPresence" ("id", "mode", "seenAt") VALUES (${id}, ${mode}, clock_timestamp())
    ON CONFLICT ("id") DO UPDATE SET "mode"=EXCLUDED."mode", "seenAt"=EXCLUDED."seenAt"`;
  await db.$executeRaw`DELETE FROM "WorkerPresence" WHERE "seenAt" < clock_timestamp() - interval '1 day'`;
}

export async function removeWorker(id: string) {
  await getPrisma().workerPresence.deleteMany({ where: { id } });
}

export async function workerReadiness(mode: string) {
  const [counts] = await getPrisma().$queryRaw<{ total: number }[]>`
    SELECT COUNT(*)::integer AS total FROM "WorkerPresence" WHERE "mode" = ${mode}
      AND "seenAt" >= clock_timestamp() - interval '45 seconds'`;
  return counts.total;
}

export async function studioOperations(studioId: string) {
  const db = getPrisma();
  const [projects, jobs, review] = await Promise.all([
    db.project.count({ where: { studioId, trashedAt: null, workshop: false } }),
    db.job.count({ where: { studioId, state: { in: [...ACTIVE_STATES] } } }),
    db.job.count({ where: { studioId, state: "review" } }),
  ]);
  return { projects, jobs, review };
}

export async function cutoverCounts() {
  const db = getPrisma();
  return db.$transaction(async (tx) => {
    const [cuentas, estudios, proyectos, papelera, versiones, recursos, recursosEstilos, estilos, recetas, firmas, cola, costos, costosHistoricos] = await Promise.all([
      tx.user.count(), tx.studio.count(), tx.project.count(), tx.project.count({ where: { trashedAt: { not: null } } }),
      tx.stepVersion.count(), tx.projectArtifact.count(), tx.presetArtifact.count(), tx.preset.count(), tx.recipe.count(),
      tx.stepState.count({ where: { activeNumber: { not: null }, signature: { not: null } } }),
      tx.job.groupBy({ by: ["state"], _count: { _all: true } }),
      tx.costEvent.groupBy({ by: ["simulated"], _sum: { amountUsd: true }, _count: { _all: true } }),
      tx.legacyJournal.count({ where: { kind: "coste" } }),
    ]);
    return { cuentas, estudios, proyectos, papelera, versiones, recursos: recursos + recursosEstilos, estilos, recetas, firmas,
      costos_historicos: costosHistoricos,
      cola: Object.fromEntries(cola.map((row) => [row.state, row._count._all])),
      costos: costos.map((row) => ({ simulado: row.simulated, consumos: row._count._all, usd: row._sum.amountUsd?.toFixed(8) ?? "0" })) };
  }, { isolationLevel: "RepeatableRead" });
}
