import { spawn } from "node:child_process";
import { mkdtemp, realpath, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, isAbsolute, join } from "node:path";
import { z } from "zod";
import { configuredProviders, studioProviders } from "@/server/config/worker";
import { StageFailure } from "@/server/errors/job-errors";

const ALLOWED_ENV = ["PATH", "Path", "SystemRoot", "WINDIR", "ComSpec", "PATHEXT", "TEMP", "TMP", "LANG", "LC_ALL"];
const CODEX_OUTPUT_LIMIT = 4 * 1024 * 1024;
const STATUS_TIMEOUT_MS = 12_000;
const EXEC_TIMEOUT_MS = 15 * 60_000;
const config = ["--ignore-user-config", "--ignore-rules", "--disable", "hooks", "--disable", "shell_tool",
  "-c", 'approval_policy="never"', "-c", 'web_search="disabled"', "-c", "mcp_servers={}"];
const item = z.object({ type: z.literal("item.completed"), item: z.object({ type: z.literal("agent_message"), text: z.string() }) });
const quota = /(?:usage limit|quota|rate limit|límite de uso|cuota)/i;

function binary(): { command: string; args: string[] } {
  const configured = process.env.STUDIO_CODEX_BINARY;
  if (configured) {
    if (!isAbsolute(configured)) throw new StageFailure("CODEX_BINARY", "La ruta del CLI configurado debe ser absoluta.");
    if (extname(configured) === ".js") return { command: process.execPath, args: [configured] };
    return { command: configured, args: [] };
  }
  if (process.platform === "win32" && process.env.APPDATA) {
    return { command: process.execPath, args: [join(process.env.APPDATA, "npm", "node_modules", "@openai", "codex", "bin", "codex.js")] };
  }
  return { command: "codex", args: [] };
}

function cliEnvironment(codexHome: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { CODEX_HOME: codexHome, NODE_ENV: "production" };
  for (const name of ALLOWED_ENV) {
    const value = process.env[name];
    if (value) env[name] = value;
  }
  return env;
}

function stopProcess(pid: number): void {
  if (process.platform === "win32") {
    const killer = spawn("taskkill.exe", ["/PID", String(pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
    killer.on("error", () => {
      try { process.kill(pid, "SIGKILL"); } catch {}
    });
    return;
  }
  try { process.kill(-pid, "SIGKILL"); } catch {}
}

async function run(args: string[], cwd: string, env: NodeJS.ProcessEnv, signal: AbortSignal, input = "") {
  signal.throwIfAborted();
  const executable = binary();
  return new Promise<{ stdout: string; stderr: string; code: number | null }>((resolve, reject) => {
    const child = spawn(executable.command, [...executable.args, ...args], {
      cwd, env, shell: false, detached: process.platform !== "win32", windowsHide: true, stdio: "pipe",
    });
    let stdout = "";
    let stderr = "";
    let overflow = false;
    const terminate = () => { if (child.pid) stopProcess(child.pid); };
    const collect = (part: string, standardOut: boolean) => {
      if (standardOut) stdout += part;
      else stderr += part;
      if (stdout.length + stderr.length > CODEX_OUTPUT_LIMIT && !overflow) {
        overflow = true;
        terminate();
      }
    };
    signal.addEventListener("abort", terminate, { once: true });
    if (signal.aborted) terminate();
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (part: string) => collect(part, true));
    child.stderr.on("data", (part: string) => collect(part, false));
    child.stdin.on("error", () => {});
    child.on("error", () => {
      signal.removeEventListener("abort", terminate);
      reject(new StageFailure("CODEX_BINARY", "No se pudo arrancar Codex CLI."));
    });
    child.on("close", (code) => {
      signal.removeEventListener("abort", terminate);
      if (signal.aborted) reject(signal.reason);
      else if (overflow) reject(new StageFailure("CODEX_OUTPUT_LIMIT", "La respuesta de Codex supera el tamaño permitido."));
      else resolve({ stdout, stderr, code });
    });
    child.stdin.end(input);
  });
}

export async function codexSession(studioId: string, signal: AbortSignal): Promise<boolean> {
  const home = await privateHome(studioId);
  if (!home) return false;
  const directory = await mkdtemp(join(tmpdir(), "delta-codex-login-"));
  try {
    const status = await run(["login", "status"], directory, cliEnvironment(home),
      AbortSignal.any([signal, AbortSignal.timeout(STATUS_TIMEOUT_MS)]));
    return status.code === 0 && /chatgpt/i.test(status.stdout + status.stderr);
  } finally {
    await rmdir(directory).catch(() => {});
  }
}

async function privateHome(studioId: string) {
  const configured = studioProviders(studioId).codexHome;
  if (!configured) return undefined;
  const home = await realpath(configured).catch(() => null);
  if (!home) return undefined;
  const others = Object.entries(configuredProviders()).filter(([id, value]) => id !== studioId && value.codexHome);
  const paths = await Promise.all(others.map(([, value]) => realpath(value.codexHome ?? "").catch(() => null)));
  const normalize = (path: string) => process.platform === "win32" ? path.toLowerCase() : path;
  if (paths.some((path) => path && normalize(path) === normalize(home))) {
    throw new StageFailure("CODEX_SHARED_HOME", "La cuenta de Codex requiere un directorio privado para este estudio.");
  }
  return home;
}

export async function codexLogout(studioId: string, signal: AbortSignal): Promise<boolean> {
  const home = await privateHome(studioId);
  if (!home) return false;
  const directory = await mkdtemp(join(tmpdir(), "delta-codex-logout-"));
  try {
    const result = await run(["logout"], directory, cliEnvironment(home), AbortSignal.any([signal, AbortSignal.timeout(STATUS_TIMEOUT_MS)]));
    return result.code === 0;
  } finally {
    await rmdir(directory).catch(() => {});
  }
}

function finalMessage(stdout: string): unknown {
  let final = "";
  for (const line of stdout.split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const entry = item.safeParse(JSON.parse(line));
      if (entry.success) final = entry.data.item.text;
    } catch {}
  }
  const normalized = final.replace(/^\s*```(?:json)?\s*/i, "").replace(/\s*```\s*$/, "");
  try { return JSON.parse(normalized); } catch {
    throw new StageFailure("CODEX_INVALID_RESPONSE", "Codex no devolvió el documento JSON esperado.");
  }
}

export async function codexJson(studioId: string, input: { model: string; effort: string }, prompt: string, signal: AbortSignal): Promise<unknown> {
  const home = await privateHome(studioId);
  if (!home || !await codexSession(studioId, signal)) {
    throw new StageFailure("CODEX_LOGIN_REQUIRED", "El estudio necesita una sesión de ChatGPT para Codex.");
  }
  const directory = await mkdtemp(join(tmpdir(), "delta-codex-stage-"));
  try {
    const execution = AbortSignal.any([signal, AbortSignal.timeout(EXEC_TIMEOUT_MS)]);
    const command = ["exec", ...config, "--sandbox", "read-only", "--ephemeral", "--skip-git-repo-check",
      "--json", "--model", input.model, "-c", `model_reasoning_effort="${input.effort}"`, "-"];
    const result = await run(command, directory, cliEnvironment(home), execution, prompt);
    if (quota.test(result.stderr) || (result.code && quota.test(result.stdout))) {
      throw new StageFailure("CODEX_QUOTA", "La sesión de Codex alcanzó su límite de uso.");
    }
    if (result.code !== 0) throw new StageFailure("CODEX_FAILED", "Codex no pudo completar la solicitud.");
    return finalMessage(result.stdout);
  } finally {
    await rmdir(directory).catch(() => {});
  }
}
