import { execFile } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import puppeteer, { type Browser } from "puppeteer-core";
import { z } from "zod";
import type { StageResult } from "@/server/domain/job";
import { asJsonObject } from "@/server/domain/json";
import { graphicsOptions, renderOptions, type renderSettings, type Composition } from "@/server/domain/visual";
import { StageFailure } from "@/server/errors/job-errors";
import { copyBlob } from "@/server/storage/media";
import { dropRenderDirectory, makeRenderDirectory, reuseShot, stashExport, storeShot } from "@/server/storage/exports";
import { draftArtifact, jsonDraft } from "./artifacts";
import { closingHtml, sceneHtml } from "./compositor";
import { projectArtifact, projectBlob, stepParams, type StageContext } from "./context";
import { composeScenes, projectFormat, sourceAudio, storedCompositions, visualHash } from "./visual-plan";
import { optimizeImage } from "./images";

const RENDER_TIMEOUT_MS = 2 * 60 * 60_000;
const FILTER_ENV = ["PATH", "Path", "SystemRoot", "WINDIR", "ComSpec", "PATHEXT", "TEMP", "TMP", "TMPDIR", "LANG", "LC_ALL", "HOME", "USERPROFILE", "LOCALAPPDATA", "XDG_RUNTIME_DIR"];
const REPORT_ERR = /^[A-Z_]+$/;

function mediaEnvironment(): NodeJS.ProcessEnv {
  return { ...Object.fromEntries(FILTER_ENV.filter((key) => process.env[key]).map((key) => [key, process.env[key]])), NODE_ENV: "production" };
}

function ffmpeg(args: string[], cwd: string, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const binary = process.env.STUDIO_FFMPEG_BINARY || "ffmpeg";
    if (binary !== "ffmpeg" && !isAbsolute(binary)) {
      reject(new StageFailure("FFMPEG_CONFIG", "La ruta de FFmpeg debe ser absoluta."));
      return;
    }
    signal.throwIfAborted();
    execFile(binary, ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-filter_threads", "1", "-filter_complex_threads", "1", ...args],
      { cwd, signal, windowsHide: true, maxBuffer: 512_000, env: mediaEnvironment() }, (error) => {
        if (signal.aborted) { reject(signal.reason); return; }
        if (!error) { resolve(); return; }
        const code = z.string().regex(REPORT_ERR).safeParse(error.code).data;
        if (code === "ENOENT") reject(new StageFailure("FFMPEG_MISSING", "No se encontró FFmpeg en el worker."));
        else reject(new StageFailure("FFMPEG_FAILED", "FFmpeg no pudo codificar el montaje."));
      });
  });
}

function videoSize(context: StageContext, settings: z.output<typeof renderSettings>) {
  const landscape = projectFormat(context.project) === "horizontal";
  const width = settings.ancho ?? (landscape ? 1920 : 1080);
  const height = settings.alto ?? (landscape ? 1080 : 1920);
  if ((landscape && width <= height) || (!landscape && width >= height)) {
    throw new StageFailure("VIDEO_FORMAT", "La resolución no coincide con la orientación del proyecto.");
  }
  return { width, height };
}

function subtitleTime(seconds: number) {
  const centiseconds = Math.max(0, Math.round(seconds * 100));
  const hours = Math.floor(centiseconds / 360_000);
  const minutes = Math.floor(centiseconds / 6000) % 60;
  const rest = Math.floor(centiseconds / 100) % 60;
  return `${hours}:${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}.${String(centiseconds % 100).padStart(2, "0")}`;
}

function subtitles(scenes: Composition[], size: { width: number; height: number }, graphics: z.output<typeof graphicsOptions>) {
  const hex = graphics.paleta.texto.slice(1).match(/../g)?.reverse().join("") ?? "FFFFFF";
  const fontSize = Math.max(12, Math.round(Math.min(size.width, size.height) * graphics.subtitulo_tam / 560));
  const margin = Math.round(size.height * 0.10);
  const lines = scenes.flatMap((scene) => scene.subtitulos.map((caption) => {
    const content = caption.texto.replace(/[\\{}\r\n]/gu, " ");
    return `Dialogue: 0,${subtitleTime(caption.t_in)},${subtitleTime(caption.t_out)},Default,,0,0,0,,${content}`;
  }));
  return { lines, text: `[Script Info]
ScriptType: v4.00+
PlayResX: ${size.width}
PlayResY: ${size.height}
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Verdana,${fontSize},&H00${hex},&H000000FF,&H00000000,&H80000000,-1,0,0,0,100,100,0,0,1,3,1,2,18,18,${margin},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${lines.join("\n")}\n` };
}

async function startBrowser(directory: string, size: { width: number; height: number }) {
  const executablePath = process.env.STUDIO_CHROMIUM_BINARY || undefined;
  if (executablePath && !isAbsolute(executablePath)) throw new StageFailure("CHROMIUM_CONFIG", "La ruta de Chromium debe ser absoluta.");
  try {
    return await puppeteer.launch({ executablePath, channel: executablePath ? undefined : "chrome", headless: true, pipe: true,
      userDataDir: join(directory, "browser"), timeout: 15_000, protocolTimeout: 20_000, env: mediaEnvironment(),
      handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false, defaultViewport: size,
      args: ["--disable-background-networking", "--disable-sync", "--no-first-run"] });
  } catch {
    throw new StageFailure("CHROMIUM_FAILED", "No se pudo iniciar Chromium para componer el video.");
  }
}

function encoding() {
  return ["-c:v", "libx264", "-threads", "2", "-preset", "veryfast", "-crf", "21", "-pix_fmt", "yuv420p", "-an"];
}

async function clip(input: { name: string; frames: number; fps: number; size: string; from: string; previous?: string;
  still?: boolean; tail?: boolean; transition?: Composition["transicion"]; movement?: Composition["movimiento"] }, directory: string, signal: AbortSignal) {
  const duration = input.frames / input.fps;
  const [width, height] = input.size.split("x");
  const frames = Math.max(input.frames - 1, 1);
  let motion: string;
  if (input.still) motion = `zoompan=z=1:x=iw/2-iw/(2*zoom):y=ih/2-ih/(2*zoom):d=${input.frames}:s=${input.size}:fps=${input.fps}`;
  else if (input.movement) {
    const [sx, sy, sw, sh] = input.movement.ventana_ini;
    const [ex, ey, ew, eh] = input.movement.ventana_fin;
    const progress = `(on/${frames})`;
    const eased = `(3*${progress}*${progress}-2*${progress}*${progress}*${progress})`;
    const interpolate = (start: number, end: number) => `(${start}+(${end}-${start})*${eased})`;
    const zoomStart = Math.min(1.35, Math.max(1, 1 / Math.max(sw, sh)));
    const zoomEnd = Math.min(1.35, Math.max(1, 1 / Math.max(ew, eh)));
    const zoom = interpolate(zoomStart, zoomEnd);
    const centerX = interpolate(sx + sw / 2, ex + ew / 2);
    const centerY = interpolate(sy + sh / 2, ey + eh / 2);
    const x = `min(max(iw*${centerX}-iw/(2*zoom),0),iw-iw/zoom)`;
    const y = `min(max(ih*${centerY}-ih/(2*zoom),0),ih-ih/zoom)`;
    motion = `zoompan=z='${zoom}':x='${x}':y='${y}':d=${input.frames}:s=${input.size}:fps=${input.fps}`;
  } else {
    const zoom = input.still ? "1" : "1+0.0009*on";
    motion = `zoompan=z='min(${zoom},1.10)':x='iw/2-iw/(2*zoom)':y='ih/2-ih/(2*zoom)':d=${input.frames}:s=${input.size}:fps=${input.fps}`;
  }
  const transitionFilters: Record<Composition["transicion"], string | null> = {
    corte: null, negro: null, fundido: "fade", "flash-through-white": "fadewhite",
    "wipe-left": "wipeleft", "circle-open": "circleopen", "zoom-in": "zoomin",
  };
  const transitionType = input.transition ? transitionFilters[input.transition] : null;
  const args = input.previous && transitionType
    ? ["-loop", "1", "-framerate", String(input.fps), "-i", input.previous, "-i", input.from]
    : ["-i", input.from];
  if (input.previous && transitionType) {
    const overlap = Math.min(0.35, duration / 3).toFixed(3);
    const filters = `[0:v]fps=${input.fps},scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1,format=yuv420p[old];` +
      `[1:v]${motion},setsar=1,format=yuv420p[new];[old][new]xfade=transition=${transitionType}:duration=${overlap}:offset=0,format=yuv420p[v]`;
    args.push("-filter_complex", filters, "-map", "[v]");
  } else {
    let filter = motion;
    if (input.transition === "negro") filter += `,fade=t=in:st=0:d=${Math.min(0.2, duration / 3)}`;
    if (input.tail) filter += ",fade=t=out:st=0:d=0.8";
    args.push("-vf", filter);
  }
  await ffmpeg([...args, "-frames:v", String(input.frames), ...encoding(), input.name], directory, signal);
}

async function mixAudio(context: StageContext, settings: z.output<typeof renderSettings>, directory: string, duration: number) {
  const source = await sourceAudio(context.project);
  const voice = await projectArtifact(context, source.pista);
  await copyBlob(voice.checksum, join(directory, "narracion.wav"));
  const inputs = ["-i", "narracion.wav"];
  const tracks = [`[1:a]apad,atrim=duration=${duration}[voice]`];
  const labels = ["[voice]"];
  const sound = settings.sonido;
  if (!sound.activo) return { inputs, filter: tracks.join(";"), label: labels[0] };
  if (sound.musica) {
    const music = await projectArtifact(context, sound.musica);
    await copyBlob(music.checksum, join(directory, "soundtrack.audio"));
    inputs.push("-stream_loop", "-1", "-i", "soundtrack.audio");
    tracks.push(`[2:a]volume=${sound.volumen},atrim=duration=${duration}[music]`);
    labels.push("[music]");
  }
  for (const [index, effect] of sound.efectos.entries()) {
    const file = await projectArtifact(context, effect.archivo);
    const name = `effect-${index}.audio`;
    await copyBlob(file.checksum, join(directory, name));
    tracks.push(`[${labels.length + 1}:a]volume=${effect.volumen},adelay=${Math.round(effect.t * 1000)}:all=1,atrim=duration=${duration}[e${index}]`);
    labels.push(`[e${index}]`);
    inputs.push("-i", name);
  }
  if (labels.length === 1) return { inputs, filter: tracks.join(";"), label: labels[0] };
  tracks.push(`${labels.join("")}amix=inputs=${labels.length}:duration=first:normalize=0,alimiter=limit=0.95[a]`);
  return { inputs, filter: tracks.join(";"), label: "[a]" };
}

export async function makeCallouts(context: StageContext): Promise<StageResult> {
  const scenes = await composeScenes(context.project);
  return { outputs: asJsonObject({ escenas: scenes, montaje: "montaje.json", resumen: `${scenes.length} planos compuestos` }),
    files: [await jsonDraft("montaje.json", { escenas: scenes })], size: scenes.length,
    units: scenes.map((scene) => ({ key: scene.id, outputs: asJsonObject(scene) })) };
}

export async function renderVideo(context: StageContext): Promise<StageResult> {
  const options = stepParams(context.project, "render");
  const settings = renderOptions(options);
  const size = videoSize(context, settings);
  const graphics = graphicsOptions.parse(stepParams(context.project, "callouts"));
  const parsed = storedCompositions(context.project);
  const scenes = parsed.success ? parsed.data : await composeScenes(context.project);
  const audio = await sourceAudio(context.project);
  const subtitlesFile = subtitles(scenes, size, graphics);
  const directory = await makeRenderDirectory();
  const signal = AbortSignal.any([context.signal, AbortSignal.timeout(RENDER_TIMEOUT_MS)]);
  let browser: Browser | null = null;
  const stopBrowser = () => { void browser?.close().catch(() => {}); };
  signal.addEventListener("abort", stopBrowser, { once: true });
  try {
    browser = await startBrowser(directory, size);
    signal.throwIfAborted();
    const page = await browser.newPage();
    await page.setOfflineMode(true);
    const clips: string[] = [];
    const format = `${size.width}x${size.height}`;
    let previousEnd: string | undefined;
    let previousVisual: string | null = null;
    let reused = 0;
    let renderedFrames = 0;
    for (const [index, scene] of scenes.entries()) {
      signal.throwIfAborted();
      if (!scene.imagen && !scene.cartela) throw new StageFailure("MISSING_IMAGE", `Falta material para el plano ${scene.id}.`);
      let image = scene.imagen ? await projectBlob({ ...context, signal }, scene.imagen) : undefined;
      if (image && !scene.imagen?.endsWith(".webp")) image = await optimizeImage(image);
      await context.update((index + 0.10) / (scenes.length + 2), `Componiendo plano ${scene.id}`);
      await page.setContent(sceneHtml(scene, graphics, image), { waitUntil: "load" });
      const frame = `frame-${index}.png`;
      const name = `clip-${index}.mp4`;
      await page.screenshot({ path: join(directory, frame), type: "png" });
      const frames = Math.max(1, Math.round(scene.t_out * settings.fps) - Math.round(scene.t_in * settings.fps));
      renderedFrames += frames;
      const visual = visualHash({ image: scene.checksum ?? scene.huella, card: scene.cartela ?? null, label: scene.rotulo, palette: graphics.paleta });
      const key = visualHash({ project: context.project.id, encoding: 2, visual, movement: scene.movimiento ?? null, frames, fps: settings.fps, format,
        transition: scene.transicion, previous: scene.transicion === "corte" || scene.transicion === "negro" ? null : previousVisual });
      if (await reuseShot(key, join(directory, name))) reused++;
      else {
        await clip({ name, frames, fps: settings.fps, size: format, from: frame, previous: previousEnd,
          still: Boolean(scene.cartela), transition: scene.transicion, movement: scene.movimiento }, directory, signal);
        await storeShot(key, join(directory, name));
      }
      previousEnd = `last-${index}.png`;
      await ffmpeg(["-sseof", "-0.05", "-i", name, "-frames:v", "1", previousEnd], directory, signal);
      previousVisual = visual;
      clips.push(name);
    }
    const tailDuration = settings.cierre ? 1.5 : 3;
    if (settings.cierre) {
      const logo = await readFile(join(process.cwd(), "public", "studio-media", "delta.png"));
      await page.setContent(closingHtml(logo), { waitUntil: "load" });
      await page.screenshot({ path: join(directory, "closing.png"), type: "png" });
    }
    await browser.close();
    browser = null;
    const still = settings.cierre ? "closing.png" : previousEnd;
    if (!still) throw new StageFailure("MISSING_SHOTS", "El montaje no tiene planos.");
    const last = "tail.mp4";
    const tailFrames = Math.round(tailDuration * settings.fps);
    await clip({ name: last, frames: tailFrames, fps: settings.fps, size: format, from: still,
      still: true, tail: !settings.cierre }, directory, signal);
    clips.push(last);
    await context.update(0.90, "Mezclando audio y subtítulos");
    await writeFile(join(directory, "clips.txt"), clips.map((name) => `file '${name}'`).join("\n"));
    await writeFile(join(directory, "subtitulos.ass"), subtitlesFile.text);
    const duration = Math.max(renderedFrames + tailFrames, Math.round(audio.duracion * settings.fps)) / settings.fps;
    const mixed = await mixAudio(context, settings, directory, duration);
    const videoFilter = subtitlesFile.lines.length ? "[0:v]ass=subtitulos.ass[v]" : "[0:v]null[v]";
    await ffmpeg(["-f", "concat", "-safe", "1", "-i", "clips.txt", ...mixed.inputs, "-filter_complex", `${videoFilter};${mixed.filter}`,
      "-map", "[v]", "-map", mixed.label, "-c:v", "libx264", "-threads", "2", "-preset", "veryfast", "-crf", "21",
      "-c:a", "aac", "-b:a", "160k", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-shortest", "export.mp4"], directory, signal);
    const file = await draftArtifact("subtitulos.ass", Buffer.from(subtitlesFile.text));
    const final = await stashExport(join(directory, "export.mp4"), signal);
    return { outputs: { mux: "mp4", resolucion: [size.width, size.height], fps: settings.fps,
      duracion: duration, subtitulos: file.name, planos: scenes.length, clips_reutilizados: reused, resumen: `${scenes.length} planos montados` },
    files: [file], units: scenes.map((scene) => ({ key: scene.id, outputs: { huella: scene.huella, t_in: scene.t_in, t_out: scene.t_out } })),
    size: scenes.length, export: final };
  } finally {
    signal.removeEventListener("abort", stopBrowser);
    await browser?.close().catch(() => {});
    await dropRenderDirectory(directory).catch(() => {});
  }
}
