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

function launch(args: string[], worker = false): void {
  const child = spawn(process.execPath, args, { stdio: "inherit", windowsHide: true, detached: process.platform !== "win32" });
  children.push(child);
  child.once("error", () => stop(1));
  child.once("exit", (code) => {
    if (worker && code === 75 && !stopping) { launch(args, true); return; }
    stop(code ?? 1);
  });
}

const webArgs = process.argv.slice(2);
let webCommand = "dev";
if (webArgs[0] === "--production") {
  webCommand = "start";
  webArgs.shift();
}
// Turbopack traces dynamic media/CLI filesystem access across the project and can invalidate its own output repeatedly.
const bundler = webCommand === "dev" && !webArgs.some((arg) => ["--webpack", "--turbopack", "--turbo"].includes(arg)) ? ["--webpack"] : [];
launch([next, webCommand, ...bundler, "--hostname", "127.0.0.1", ...webArgs]);
launch(["--import", "tsx", "src/server/worker/main.ts"], true);
