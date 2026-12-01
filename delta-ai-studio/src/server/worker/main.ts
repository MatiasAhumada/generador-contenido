import "dotenv/config";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { getPrisma } from "@/lib/prisma";
import { cleanupExpiredExports, cleanupOrphans } from "@/server/repository/export.repository";
import { cleanupAllRemoteMediaCopies } from "@/server/repository/media.repository";
import { removeWorker, touchWorker } from "@/server/repository/operations.repository";
import { providerMode } from "@/server/config/worker";
import { cleanupImageRecovery } from "@/server/storage/media";
import { runQueue } from "./queue";

const shutdown = new AbortController();
const workerId = randomUUID();
for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => shutdown.abort());

async function maintainExports(signal: AbortSignal) {
  let orphansAfter = 0;
  while (!signal.aborted) {
    try {
      await cleanupExpiredExports();
      await cleanupImageRecovery();
      if (Date.now() >= orphansAfter) {
        await cleanupOrphans();
        await cleanupAllRemoteMediaCopies();
        orphansAfter = Date.now() + 30 * 60_000;
      }
    } catch {
      if (!signal.aborted) console.error("EXPORT_CLEANUP_UNAVAILABLE");
    }
    await delay(15_000, undefined, { signal }).catch(() => {});
  }
}

async function signalPresence(signal: AbortSignal) {
  const mode = providerMode();
  while (!signal.aborted) {
    try { await touchWorker(workerId, mode); }
    catch { if (!signal.aborted) console.error("WORKER_PRESENCE_UNAVAILABLE"); }
    await delay(12_000, undefined, { signal }).catch(() => {});
  }
}

try {
  console.log("Worker del estudio en marcha.");
  await Promise.all([runQueue(shutdown.signal), maintainExports(shutdown.signal), signalPresence(shutdown.signal)]);
} finally {
  shutdown.abort();
  await removeWorker(workerId).catch(() => {});
  await getPrisma().$disconnect();
}
