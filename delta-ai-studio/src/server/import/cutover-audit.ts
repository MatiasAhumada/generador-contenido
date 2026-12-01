import "dotenv/config";
import { parseArgs } from "node:util";
import { z } from "zod";
import { getPrisma } from "@/lib/prisma";
import { writeMode } from "@/server/config/cutover";
import { providerMode } from "@/server/config/worker";
import { readDatabaseUrl } from "@/server/config/environment";
import { cutoverCounts, workerReadiness } from "@/server/repository/operations.repository";

async function main() {
  const { values } = parseArgs({ options: { "require-drained": { type: "boolean" }, "require-worker": { type: "boolean" } } });
  const url = new URL(readDatabaseUrl(process.env.DATABASE_URL));
  const name = z.string().min(1).parse(process.env.STUDIO_IMPORT_DATABASE);
  if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) || decodeURIComponent(url.pathname.slice(1)) !== name ||
    ["postgres", "template0", "template1"].includes(name)) throw new Error("Destino inválido");
  try {
    const counts = await cutoverCounts();
    const drained = !(counts.cola.queued || counts.cola.running);
    const workers = await workerReadiness(providerMode());
    console.log(JSON.stringify({ ...counts, cola_drenada: drained, workers, escrituras: writeMode() }, null, 2));
    if ((values["require-drained"] && !drained) || (values["require-worker"] && !workers)) process.exitCode = 1;
  } finally {
    await getPrisma().$disconnect();
  }
}

main().catch(() => {
  console.error("No se pudo auditar la base. Revisá la conexión de desarrollo y el esquema aplicado.");
  process.exitCode = 1;
});
