import { deliverySize, reviewPolicy } from "@/constants/final-review.constant";
import { requireLocalTiming } from "@/server/domain/narration";
import { spendingMode } from "@/server/domain/production-spending";
import { codexReviewer, muxExport, reviewedExport } from "./final-review";
import { editorialPlan } from "./editorial-assets";
import { assertCastAssetEvidence, assertCastComposition } from "./cast-evidence";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import puppeteer, { type Browser } from "puppeteer-core";
import { z } from "zod";
import type { StageResult } from "@/server/domain/job";
import { asJsonObject } from "@/server/domain/json";
import { graphicsOptions, renderOptions, type renderSettings, type Composition } from "@/server/domain/visual";
import { StageFailure } from "@/server/errors/job-errors";
import { copyBlob, hashFile, verifyBlob } from "@/server/storage/media";
import { dropRenderDirectory, makeRenderDirectory, reuseShot, stashExport, storeShot } from "@/server/storage/exports";
import { draftArtifact, jsonDraft } from "./artifacts";
import { closingHtml, sceneHtml } from "./compositor";
import { projectArtifact, projectBlob, stepParams, stepOutputs, type StageContext } from "./context";
import { composeScenes, projectFormat, sourceAudio, storedCompositions, visualHash } from "./visual-plan";
import { optimizeImage } from "./images";
import { ffmpeg, mediaEnvironment } from "./media-process";
import { shortProfile } from "@/server/domain/short";
import { duckMusic } from "./short-music";
import { renderMotionClip, verifySceneMotion } from "./motion-render";
import { renderThreeClip } from "./three-render";
import { automaticShort } from "./automatic-short";
import { cartoonAnimation } from "@/schemas/automatic-short.schema";

const RENDER_TIMEOUT_MS = 2 * 60 * 60_000;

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

function captionPages(text: string, capacity: number) {
  const lines: string[] = [];
  let line = "";
  for (const word of text.replace(/[\\{}]/gu, " ").split(/\s+/u).filter(Boolean)) {
    if (line && line.length + 1 + word.length <= capacity) {
      line += " " + word;
      continue;
    }
    if (line) lines.push(line);
    const chars = Array.from(word);
    while (chars.length > capacity) lines.push(chars.splice(0, capacity).join(""));
    line = chars.join("");
  }
  if (line) lines.push(line);
  const pages: string[][] = [];
  for (let i = 0; i < lines.length; i += 2) pages.push(lines.slice(i, i + 2));
  return pages;
}

export function subtitles(scenes: Pick<Composition, "subtitulos">[], size: { width: number; height: number }, graphics: z.output<typeof graphicsOptions>, story = false) {
  const hex = graphics.paleta.texto.slice(1).match(/../g)?.reverse().join("") ?? "FFFFFF";
  const accent = graphics.paleta.acento.slice(1).match(/../g)?.reverse().join("") ?? "E0E37D";
  const side = Math.ceil(size.width * .1);
  const margin = Math.ceil(size.height * .2);
  const fontSize = Math.max(12, Math.round(Math.min(size.width, size.height) * Math.min(34, graphics.subtitulo_tam) / 560));
  const capacity = Math.max(1, Math.floor((size.width - 2 * side - 12) / (fontSize * 1.1)));
  const lines = scenes.flatMap(scene => scene.subtitulos.flatMap(caption => {
    const pages = captionPages(caption.texto, capacity);
    if (!pages.length) return [];
    const span = (caption.t_out - caption.t_in) / pages.length;
    return pages.map((page, index) => {
      let highlighted = false;
      const content = page.map(line => line.split(" ").map(word => {
        if (!story || highlighted || word.replace(/[^\p{L}]/gu, "").length < 4) return word;
        highlighted = true;
        return `{\\1c&H00${accent}&}${word}{\\1c&H00FFFFFF&}`;
      }).join(" ")).join("\\N");
      const start = caption.t_in + span * index;
      return `Dialogue: 0,${subtitleTime(start)},${subtitleTime(start + span)},Default,,0,0,0,,${content}`;
    });
  }));
  return { lines, text: `[Script Info]
ScriptType: v4.00+
PlayResX: ${size.width}
PlayResY: ${size.height}
WrapStyle: 2

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Verdana,${fontSize},&H00${story ? "FFFFFF" : hex},&H000000FF,&H00000000,&H80000000,-1,0,0,0,100,100,0,0,1,${story ? 5 : 3},1,2,${side},${side},${margin},1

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
  const musicPath = sound.musica;
  const paths = sound.efectos.map(effect => effect.archivo);
  if (musicPath) paths.push(musicPath);
  if (paths.some(path => !sound.fuentes.some(source => source.archivo === path && source.licencia.trim()))) {
    throw new StageFailure("SHORT_MUSIC_LICENSE", "Registrá la fuente y licencia de cada pista o desactivá el fondo.");
  }
  if (musicPath) {
    const music = await projectArtifact(context, musicPath);
    await copyBlob(music.checksum, join(directory, "soundtrack.audio"));
    inputs.push("-stream_loop", "-1", "-i", "soundtrack.audio");
    tracks.push(...duckMusic(sound.volumen, duration));
    labels[0] = "[narration]";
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
  if (!automaticShort(context.project.config)) await assertCastAssetEvidence(context);
  const scenes = await composeScenes(context.project);
  if (!automaticShort(context.project.config)) assertCastComposition(context, scenes);
  const files = [await jsonDraft("montaje.json", { escenas: scenes })];
  const outputs = asJsonObject({ escenas: scenes, montaje: "montaje.json", resumen: `${scenes.length} planos compuestos` });
  return { outputs, files, size: scenes.length,
    units: scenes.map((scene) => ({ key: scene.id, outputs: asJsonObject(scene) })) };
}

async function verifyRenderInputs(context: StageContext) {
  const voice = context.project.steps.find(step => step.key === "voz");
  if (!voice?.activeNumber) return;
  const base = `pasos/voz/v${voice.activeNumber}/`;
  for (const name of ["narracion.wav", "palabras.json"]) {
    const path = base + name;
    if (name === "palabras.json" && !context.project.files.some(file => file.path === path)
        && spendingMode(context.project.config) !== "local") continue;
    const artifact = await projectArtifact(context, path);
    if (!await verifyBlob(artifact.checksum)) {
      throw new StageFailure("MISSING_STAGE_FILE", "La narración guardada no coincide con la versión activa.");
    }
  }
}

export async function renderVideo(context: StageContext): Promise<StageResult> {
  if (context.job.attempt > 1) await verifyRenderInputs(context);
  const editorial=asJsonObject(context.project.config).editorial_fotograma_v1===true;
  const approved=editorial?await editorialPlan(context):null;
  if(approved&&(stepOutputs(context.project,"assets").fotogramas_aprobados!==approved.frameHash||stepOutputs(context.project,"assets").timeline!==approved.signature))throw new StageFailure("EDITORIAL_CLIP_REQUIRED","Los clips o sus tiempos no corresponden a la voz y bases individuales vigentes. Reanudá Imágenes sin regenerar la voz.");
  if (!automaticShort(context.project.config)) await assertCastAssetEvidence(context);
  const options = stepParams(context.project, "render");
  const settings = renderOptions(options);
  const profile = asJsonObject(asJsonObject(context.project.config).shorts ?? {});
  const mode = spendingMode(context.project.config);
  const inspect = mode === "local" || profile.modalidad === "premium";
  let size = videoSize(context, settings);
  if (inspect) size = deliverySize;
  const graphics = graphicsOptions.parse(stepParams(context.project, "callouts"));
  const parsed = storedCompositions(context.project);
  const scenes = parsed.success ? parsed.data : await composeScenes(context.project);
  if (!automaticShort(context.project.config)) assertCastComposition(context, scenes);
  const layered = ["capas", "hibrido", "automatico"].includes(String(stepParams(context.project, "assets").modo_visual));
  const local = approved?.local;
  if (local && (scenes.length !== local.length || scenes.some((scene, index) => {
    const expected = local[index];
    return scene.id !== expected.id || scene.imagen !== expected.imagen || scene.checksum !== expected.checksum
      || scene.t_in !== expected.t_in || scene.t_out !== expected.t_out || scene.clip
      || !scene.animacion || visualHash({ animation: scene.animacion, checksum: scene.checksum }) !== expected.huella;
  }))) throw new StageFailure("EDITORIAL_FRAME_CHANGED", "Recomponé los planos con las bases y la voz vigentes.");
  if (editorial && !local && scenes.some(scene=>!scene.clip||!scene.clip_duracion||scene.referencia_huella!==approved?.shots.find(s=>s.id===scene.id)?.frame.checksum))throw new StageFailure("EDITORIAL_CLIP_REQUIRED","Cada plano requiere un clip verificado del fotograma aprobado; no se exportan imágenes inmóviles.");
  if (layered && !editorial && scenes.some((scene) => !scene.animacion)) throw new StageFailure("MOTION_PLAN_REQUIRED", "El montaje por capas necesita una acción válida en cada escena.");
  const motionChecks = [];
  const audio = await sourceAudio(context.project);
  let target = audio.duracion;
  if (mode === "local") {
    target = requireLocalTiming(audio);
    scenes[scenes.length - 1].t_out = target;
  }
  const story = asJsonObject(context.project.config).historias_animadas === true;
  const captions = (corrected: boolean) => {
    if (corrected) return subtitles(scenes, size, { ...graphics, subtitulo_tam: reviewPolicy.correctedFont }, story).text;
    return subtitles(scenes, size, graphics, story).text;
  };
  const directory = await makeRenderDirectory();
  const signal = AbortSignal.any([context.signal, AbortSignal.timeout(RENDER_TIMEOUT_MS)]);
  let browser: Browser | null = null;
  const stopBrowser = () => { void browser?.close().catch(() => {}); };
  signal.addEventListener("abort", stopBrowser, { once: true });
  try {
    if (scenes.some((scene) => !scene.animacion && !scene.clip) || settings.cierre) browser = await startBrowser(directory, size);
    signal.throwIfAborted();
    const page = await browser?.newPage();
    await page?.setOfflineMode(true);
    const clips: string[] = [];
    const format = `${size.width}x${size.height}`;
    let previousEnd: string | undefined;
    let previousVisual: string | null = null;
    let reused = 0;
    let renderedFrames = 0;
    for (const [index, scene] of scenes.entries()) {
      signal.throwIfAborted();
      if (!scene.animacion && !scene.imagen && !scene.cartela && !scene.clip) throw new StageFailure("MISSING_IMAGE", `Falta material para el plano ${scene.id}.`);
      let image = !scene.animacion && scene.imagen ? await projectBlob({ ...context, signal }, scene.imagen) : undefined;
      if (image && !scene.imagen?.endsWith(".webp")) image = await optimizeImage(image);
      await context.update((index + 0.10) / (scenes.length + 2), `Componiendo plano ${scene.id}`);
      if (!scene.animacion && !scene.clip && page) await page.setContent(sceneHtml(scene, graphics, image), { waitUntil: "load" });
      const frame = `frame-${index}.png`;
      const name = `clip-${index}.mp4`;
      if (!scene.animacion && !scene.clip && page) await page.screenshot({ path: join(directory, frame), type: "png" });
      let backgroundVideo: string | undefined;
      let backgroundImage: string | undefined;
      if (local && scene.imagen) {
        const background = await projectBlob({ ...context, signal }, scene.imagen);
        if (createHash("sha256").update(background).digest("hex") !== scene.checksum) throw new StageFailure("EDITORIAL_FRAME_CHANGED", "La ilustración aprobada cambió.");
        backgroundImage = `set-${index}.webp`;
        await writeFile(join(directory, backgroundImage), background);
      }
      let sourceHash: string | null = null;
      if (scene.clip) { backgroundVideo = `external-${index}.mp4`; const source = await projectArtifact(context, scene.clip); sourceHash = source.checksum; await copyBlob(source.checksum, join(directory, backgroundVideo)); }
      const frames = Math.max(1, Math.round(scene.t_out * settings.fps) - Math.round(scene.t_in * settings.fps));
      renderedFrames += frames;
      const visual = visualHash({ animation: scene.animacion ?? null, clip: sourceHash, seconds: scene.clip_duracion ?? null, engine: 4, image: scene.checksum ?? scene.huella, card: scene.cartela ?? null, label: scene.rotulo, palette: graphics.paleta });
      const key = visualHash({ studio: context.job.studioId, mode: context.payload.providerMode, project: context.project.id, encoding: editorial ? 4 : 2, visual, movement: scene.movimiento ?? null, frames, fps: settings.fps, format,
        transition: scene.transicion, previous: scene.transicion === "corte" || scene.transicion === "negro" ? null : previousVisual });
      if (scene.animacion && !("motor" in scene.animacion && scene.animacion.motor === "three")) motionChecks.push(await verifySceneMotion(scene.animacion, "local"));
      const three = scene.animacion && "motor" in scene.animacion && scene.animacion.motor === "three";
      const cached = await reuseShot(key, join(directory, name));
      if (cached) {
        reused++;
        if (cached.evidence) motionChecks.push(cached.evidence);
      } else {
        const before = motionChecks.length;
        if(editorial&&backgroundVideo) {
          const duration=frames/settings.fps;
          await ffmpeg(["-i",backgroundVideo,"-vf",`setpts=${duration/(scene.clip_duracion??5)}*(PTS-STARTPTS),scale=${size.width}:${size.height}:force_original_aspect_ratio=increase,crop=${size.width}:${size.height},fps=${settings.fps}`,"-frames:v",String(frames),"-an","-c:v","libx264","-pix_fmt","yuv420p",name],directory,signal);
          motionChecks.push({scene:scene.id,source:scene.clip,verified:"provider_clip",frames});
        }
        else if (three && scene.animacion) motionChecks.push(await renderThreeClip(cartoonAnimation.parse(scene.animacion), { directory, name, frames, fps: settings.fps, width: size.width, height: size.height, signal }));
        else if (scene.animacion) await renderMotionClip(scene.animacion, "local", { directory, name, frames, fps: settings.fps, width: size.width, height: size.height, backgroundVideo, backgroundImage, signal });
        else await clip({ name, frames, fps: settings.fps, size: format, from: frame, previous: previousEnd,
          still: Boolean(scene.cartela), transition: scene.transicion, movement: scene.movimiento }, directory, signal);
        signal.throwIfAborted();
        await storeShot(key, join(directory, name), motionChecks[before] ?? null);
      }
      previousEnd = `last-${index}.png`;
      await ffmpeg(["-sseof", "-0.05", "-i", name, "-frames:v", "1", previousEnd], directory, signal);
      previousVisual = (await hashFile(join(directory, previousEnd))).checksum;
      clips.push(name);
    }
    let tailDuration = 3;
    if (settings.cierre) tailDuration = 1.5;
    if (inspect || shortProfile(context.project.config)) tailDuration = 0;
    if (settings.cierre) {
      const logo = await readFile(join(process.cwd(), "public", "studio-media", "delta.png"));
      await page?.setContent(closingHtml(logo), { waitUntil: "load" });
      await page?.screenshot({ path: join(directory, "closing.png"), type: "png" });
    }
    await browser?.close();
    browser = null;
    const still = settings.cierre ? "closing.png" : previousEnd;
    if (!still) throw new StageFailure("MISSING_SHOTS", "El montaje no tiene planos.");
    const last = "tail.mp4";
    const tailFrames = Math.round(tailDuration * settings.fps);
    if (tailFrames > 0) {
      await clip({ name: last, frames: tailFrames, fps: settings.fps, size: format, from: still,
        still: true, tail: !settings.cierre }, directory, signal);
      clips.push(last);
    }
    await context.update(0.90, "Mezclando audio y subtítulos");
    await writeFile(join(directory, "clips.txt"), clips.map((name) => `file '${name}'`).join("\n"));
    let duration = Math.max(renderedFrames + tailFrames, Math.ceil(audio.duracion * settings.fps)) / settings.fps;
    if (inspect) duration = target;
    const mixed = await mixAudio(context, settings, directory, duration);
    let review;
    if (inspect) {
      await context.update(.94, "Revisando el montaje final");
      const shots = scenes.map(({ id, t_in, t_out, direccion }) => ({ id, t_in, t_out, direccion }));
      review = await reviewedExport(directory, signal, mixed, {
        shots, duration, fps: settings.fps, mode, script: audio.bloques.map(block => block.texto),
      }, captions, codexReviewer(context, signal), context.payload.providerMode === "fixture");
    } else {
      await muxExport(directory, signal, mixed, captions(false));
    }
    const file = await draftArtifact("subtitulos.ass", Buffer.from(review?.ass ?? captions(false)));
    const motionReport = await jsonDraft("movimiento-verificado.json", { engine: 2, escenas: motionChecks });
    const files = [file, motionReport];
    if (review) files.push(await jsonDraft(reviewPolicy.report, review.report));
    const final = await stashExport(join(directory, "export.mp4"), signal);
    return { outputs: { mux: "mp4", resolucion: [size.width, size.height], fps: settings.fps,
      ...(review && { revision_final: reviewPolicy.report, requiere_revision: review.pending }),
      duracion: duration, subtitulos: file.name, planos: scenes.length, clips_reutilizados: reused, resumen: `${scenes.length} planos montados` },
    files, units: scenes.map((scene) => ({ key: scene.id, outputs: { huella: scene.huella, t_in: scene.t_in, t_out: scene.t_out } })),
    size: scenes.length, export: final };
  } finally {
    signal.removeEventListener("abort", stopBrowser);
    await browser?.close().catch(() => {});
    await dropRenderDirectory(directory).catch(() => {});
  }
}
