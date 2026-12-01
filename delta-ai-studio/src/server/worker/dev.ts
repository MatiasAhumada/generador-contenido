import { spawn, type ChildProcess } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const next = require.resolve("next/dist/bin/next");
const children: ChildProcess[] = [];
let stopping = false;

function stop(code: number): void {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) {
    if (!child.pid || child.exitCode != null || child.signalCode) continue;
    if (process.platform === "win32") {
      const clean = spawn("taskkill.exe", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
      clean.on("error", () => child.kill());
    } else {
      try { process.kill(-child.pid, "SIGTERM"); } catch {}
    }
  }
}

for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => stop(0));

function launch(args: string[]): void {
  const child = spawn(process.execPath, args, { stdio: "inherit", windowsHide: true, detached: process.platform !== "win32" });
  children.push(child);
  child.once("error", () => stop(1));
  child.once("exit", (code) => stop(code ?? 1));
}

launch([next, "dev", "--hostname", "127.0.0.1", ...process.argv.slice(2)]);
launch(["--import", "tsx", "src/server/worker/main.ts"]);
