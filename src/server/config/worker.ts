import { isAbsolute, resolve } from "node:path";
import { z } from "zod";
import { DEFAULT_HEARTBEAT_MS, DEFAULT_LEASE_MS, DEFAULT_POLL_MS } from "@/constants/jobs.constant";
import { executionMode } from "@/server/domain/job";

const setting = z.coerce.number().int().min(100).max(600_000);
const workerSchema = z.object({
  leaseMs: setting.default(DEFAULT_LEASE_MS), heartbeatMs: setting.default(DEFAULT_HEARTBEAT_MS),
  pollMs: setting.default(DEFAULT_POLL_MS),
  fixtureDelayMs: z.coerce.number().int().nonnegative().max(20_000).default(45),
});

export function providerMode() {
  const chosen = executionMode.safeParse(process.env.STUDIO_PROVIDER_MODE ?? "live");
  if (!chosen.success) throw new Error("STUDIO_PROVIDER_MODE no es válido.");
  return chosen.data;
}

export function fixtureAudio() {
  return z.enum(["silence", "pulse"]).default("silence").parse(process.env.STUDIO_FIXTURE_AUDIO);
}

export function workerConfig() {
  const values = workerSchema.parse({
    leaseMs: process.env.STUDIO_LEASE_MS, heartbeatMs: process.env.STUDIO_HEARTBEAT_MS,
    pollMs: process.env.STUDIO_POLL_MS, fixtureDelayMs: process.env.STUDIO_FIXTURE_DELAY_MS,
  });
  if (values.leaseMs < values.heartbeatMs * 3) throw new Error("El lease debe cubrir al menos tres latidos.");
  return values;
}

const providerConfiguration = z.record(z.string(), z.object({
  codexHome: z.string().refine(isAbsolute).optional(), cartesiaKey: z.string().min(1).optional(),
  openRouterKey: z.string().min(1).optional(),
  jamendoClientId: z.string().min(1).optional(), freesoundApiKey: z.string().min(1).optional(),
}));

export function configuredProviders(): z.output<typeof providerConfiguration> {
  const source = process.env.STUDIO_PROVIDER_ACCOUNTS;
  if (!source) return {};
  const decoded: unknown = JSON.parse(source);
  return providerConfiguration.parse(decoded);
}

export function studioProviders(studioId: string) {
  const configuration = configuredProviders();
  const account = configuration[studioId] ?? {};
  if (!account.codexHome) return account;
  const normalize = (path: string) => process.platform === "win32" ? resolve(path).toLowerCase() : resolve(path);
  const configuredHome = normalize(account.codexHome);
  if (Object.entries(configuration).some(([id, value]) => id !== studioId && value.codexHome && normalize(value.codexHome) === configuredHome)) {
    throw new Error("Cada estudio requiere un directorio privado para Codex.");
  }
  return account;
}
