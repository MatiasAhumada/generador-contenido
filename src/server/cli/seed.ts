import "dotenv/config";
import { getPrisma } from "@/lib/prisma";
import { readSeedAccount } from "@/server/config/seed";
import { seedOperator } from "@/server/services/operator-account.service";

async function main(): Promise<void> {
  const account = readSeedAccount();
  const database = getPrisma();
  try {
    const result = await seedOperator(account);
    console.log(JSON.stringify(result));
    if (!result.creado) console.log("El usuario ya existía. Se conservaron su contraseña, permisos y estudio.");
  } finally {
    await database.$disconnect();
  }
}

try {
  await main();
} catch {
  console.error("No se pudo ejecutar el seed. Revisá la conexión, las migraciones y que la cuenta existente tenga un estudio.");
  process.exitCode = 1;
}
