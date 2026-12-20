import { execFile } from "node:child_process";
import { isAbsolute } from "node:path";
import { z } from "zod";
import { StageFailure } from "@/server/errors/job-errors";

const FILTER_ENV = ["PATH", "Path", "SystemRoot", "WINDIR", "ComSpec", "PATHEXT", "TEMP", "TMP", "TMPDIR", "LANG", "LC_ALL", "HOME", "USERPROFILE", "LOCALAPPDATA", "XDG_RUNTIME_DIR"];

export function mediaEnvironment(): NodeJS.ProcessEnv {
  return { ...Object.fromEntries(FILTER_ENV.filter((key) => process.env[key]).map((key) => [key, process.env[key]])), NODE_ENV: "production" };
}

export function ffmpeg(args: string[], cwd: string, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const binary = process.env.STUDIO_FFMPEG_BINARY || "ffmpeg";
    if (binary !== "ffmpeg" && !isAbsolute(binary)) { reject(new StageFailure("FFMPEG_CONFIG", "La ruta de FFmpeg debe ser absoluta.")); return; }
    signal.throwIfAborted();
    execFile(binary, ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-filter_threads", "1", "-filter_complex_threads", "1", ...args],
      { cwd, signal, windowsHide: true, maxBuffer: 512_000, env: mediaEnvironment() }, (error) => {
        if (signal.aborted) { reject(signal.reason); return; }
        if (!error) { resolve(); return; }
        const code = z.string().regex(/^[A-Z_]+$/).safeParse(error.code).data;
        if (code === "ENOENT") reject(new StageFailure("FFMPEG_MISSING", "No se encontró FFmpeg en el worker."));
        else reject(new StageFailure("FFMPEG_FAILED", "FFmpeg no pudo codificar el montaje."));
      });
  });
}
