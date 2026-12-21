import "dotenv/config";
import { open, readFile } from "node:fs/promises";
import { z } from "zod";
import { generationChoiceSchema } from "@/schemas/connection.schema";
import { benchmarkPlans, compareBenchmark } from "@/server/domain/codex-benchmark";
import { ApiError } from "@/server/errors/api-error";
import { StageFailure } from "@/server/errors/job-errors";
import { codexConnection } from "@/server/providers/codex-connection";
import { collectVariant } from "@/server/services/codex-benchmark.service";

const request = z.object({
  studio: z.string().regex(/^[A-Za-z0-9_-]+$/),
  current: generationChoiceSchema, alternative: generationChoiceSchema,
});

async function run() {
  const [mode, file, destination] = process.argv.slice(2);
  const input: unknown = JSON.parse(await readFile(file, "utf8"));
  if (mode === "score") return compareBenchmark(input);
  if (mode !== "collect-authorized" || process.env.STUDIO_PROVIDER_MODE !== "live" || !destination) {
    throw new StageFailure("BENCHMARK_DISABLED", "Se requiere autorización explícita.");
  }
  const { studio, current, alternative } = request.parse(input);
  const connection = await codexConnection(studio);
  const account = await connection.read().finally(() => connection.close());
  if (!account.conectado) throw new StageFailure("CODEX_LOGIN_REQUIRED", "Conectá Codex.");
  const plans = benchmarkPlans(account.modelos, current, alternative);
  const signal = new AbortController().signal;
  const output = await open(destination, "wx", 0o600);
  try {
    await output.write("[\n");
    for (const [index, choices] of plans.entries()) {
      const samples = await collectVariant(studio, choices, signal);
      if (index) await output.write(",\n");
      await output.writeFile(JSON.stringify(samples, null, 2));
    }
    await output.write("\n]\n");
  } finally {
    await output.close();
  }
  return { destination };
}

run().then((result) => console.log(JSON.stringify(result, null, 2))).catch((error: unknown) => {
  if (error instanceof StageFailure || error instanceof ApiError) console.error(error.code);
  else console.error("BENCHMARK_INVALID_INPUT_OR_FILE");
  process.exitCode = 1;
});
