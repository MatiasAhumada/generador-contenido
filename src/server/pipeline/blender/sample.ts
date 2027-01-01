import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { blenderPilot as config, impactPlan } from "@/server/domain/impact-plan";

function digest(bytes: Buffer) {
  return createHash("sha256").update(bytes).digest("hex");
}

async function execute(binary: string, directory: string, payload: string, signal: AbortSignal) {
  const child = spawn(binary, [
    "--background", "--factory-startup", "--disable-autoexec", "--offline-mode",
    "--threads", String(config.threads), "--python-exit-code", "1",
    "--python", resolve(config.script), "--", payload,
  ], {
    cwd: directory, windowsHide: true, stdio: ["ignore", "pipe", "ignore"],
    env: { NODE_ENV: "test", SystemRoot: process.env.SystemRoot, TEMP: directory, TMP: directory, BLENDER_USER_RESOURCES: directory },
  });
  let peakBytes = 0;
  let failed = false;
  const stop = () => { child.kill("SIGKILL"); };
  signal.addEventListener("abort", stop, { once: true });
  child.once("error", () => { failed = true; });
  const lines = createInterface({ input: child.stdout });
  lines.on("line", line => {
    const peak = /^DELTA_PEAK (\d+)$/.exec(line);
    if (peak) peakBytes = Math.max(peakBytes, Number(peak[1]));
  });
  const code = await new Promise<number | null>(finish => child.once("close", finish));
  signal.removeEventListener("abort", stop);
  return { peakBytes, success: !failed && code === 0 && peakBytes > 0 };
}

export async function renderBlenderSample(input: unknown, signal: AbortSignal, timeoutMs: number = config.timeoutMs) {
  const { impacts, ...plan } = impactPlan(input);
  const started = performance.now();
  const deadline = AbortSignal.timeout(Math.min(timeoutMs, config.timeoutMs));
  const cancellation = AbortSignal.any([signal, deadline]);
  const version = config.version.join(".");
  const binary = resolve(config.root, "blender-" + version + "-windows-x64", "blender.exe");
  await mkdir(config.root, { recursive: true });
  const directory = await mkdtemp(resolve(config.root, "amber-"));
  let peakBytes = 0;
  let bytes = 0;
  const frames: string[] = [];

  async function finish(status: "missing" | "unverified" | "memory" | "failed" | "ready" | "cancelled" | "timeout") {
    const trace = {
      ...plan, status, version, binaryHash: config.binaryHash, scriptHash: config.scriptHash,
      fps: config.fps, peakBytes, bytes, elapsedMs: Math.round(performance.now() - started),
      frames, directory,
    };
    if (status !== "ready") {
      await rm(directory, { recursive: true, force: true });
      await mkdir(directory);
    }
    await writeFile(join(directory, "trace.json"), JSON.stringify(trace));
    return trace;
  }

  try {
    cancellation.throwIfAborted();
    const executable = await readFile(binary).catch(() => null);
    if (!executable) return finish("missing");
    if (digest(executable) !== config.binaryHash || digest(await readFile(config.script)) !== config.scriptHash) {
      return finish("unverified");
    }
    cancellation.throwIfAborted();
    const payload = JSON.stringify([config.version, config.memoryBytes, config.fps, impacts]);
    const result = await execute(binary, directory, payload, cancellation);
    peakBytes = result.peakBytes;
    cancellation.throwIfAborted();
    if (peakBytes > config.memoryBytes) return finish("memory");
    if (!result.success) return finish("failed");
    for (let frame = 1; frame <= impacts.length; frame++) {
      const png = await readFile(join(directory, String(frame).padStart(4, "0") + ".png"));
      bytes += png.length;
      frames.push(digest(png));
      cancellation.throwIfAborted();
    }
    return finish("ready");
  } catch {
    if (signal.aborted) return finish("cancelled");
    if (deadline.aborted) return finish("timeout");
    return finish("failed");
  }
}
