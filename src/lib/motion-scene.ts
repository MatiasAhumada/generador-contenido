import { STUDIO_NAME } from "@/constants/brand.constant";
import type { MotionScene, MotionPlan } from "@/schemas/motion.schema";

export interface MotionKeyframe { t: number; x: number; y: number; scale: number; rotation: number; opacity: number }
export interface MotionLayer { id: string; frames: MotionKeyframe[] }
const key = (t: number, x = 0, y = 0, scale = 1, rotation = 0, opacity = 1): MotionKeyframe => ({ t, x, y, scale, rotation, opacity });
const ease = (t: number) => t * t * (3 - 2 * t);

export function motionLayers(scene: MotionScene): MotionLayer[] {
  const beat = scene.beat;
  const power = scene.intensidad;
  const timing = 1 / scene.ritmo;
  const layers: MotionLayer[] = [{ id: "fondo", frames: [key(0), key(5)] }];
  const reverse = scene.accion === "rebobinado";
  const delivery = scene.accion === "entrega" || reverse;
  let box = [key(0, 0, 0, 0.8, -8, 0), key(beat, 0, 0), key(beat + 0.8, 0, -14), key(5)];
  let hand = [key(0, 240, 0, 1, 0, 0), key(5, 240, 0, 1, 0, 0)];
  if (delivery) {
    box = [key(0), key(beat - 0.2, 0, 5, 1, -2), key(beat), key(beat + 0.35, 12, 4, 1, 1), key(beat + 1.5, 320, -55, 0.95, 8), key(5, 320, -55, 0.95, 8)];
    hand = [key(0, 240), key(beat - 0.3), key(beat), key(beat + 1.5, 320, -55), key(5, 320, -55)];
    if (reverse) {
      box = box.map((frame) => ({ ...frame, t: 5 - frame.t })).reverse();
      hand = hand.map((frame) => ({ ...frame, t: 5 - frame.t })).reverse();
    }
  }
  layers.push({ id: "objeto", frames: box }, { id: "mano", frames: hand });
  const notice = scene.accion === "notificacion" || scene.accion === "respuesta";
  layers.push({ id: "tarjeta", frames: [key(0, 540, 0, 1, 0, 0), key(notice ? beat : 5, 0, 0, 1, 0, Number(notice)), key(5, 0, 0, 1, 0, Number(notice))] });
  layers.push({ id: "personaje", frames: [key(0), key(beat - 0.25, 0, 2, 1, power), key(beat), key(beat + 0.3 * timing, 0, -8 * power, 1, notice ? -6 * power : 2 * power), key(beat + 0.95 * timing, 0, -8 * power, 1, notice ? -6 * power : 2 * power), key(Math.min(4.95, beat + 1.7 * timing))] });
  layers.push({ id: "gesto", frames: [key(0, 0, 25, 1, 0, 0), key(beat + 0.35 * timing, 0, 0, 1, 0, Number(scene.actuacion === "incredulidad")), key(beat + timing, 0, 0, 1, 0, Number(scene.actuacion === "incredulidad")), key(Math.min(4.95, beat + 1.8 * timing), 0, 25, 1, 0, 0)] });
  const tap = scene.accion === "registro";
  layers.push({ id: "dedo", frames: [key(0, 100, 60, 1, 0, 0), key(beat - 0.4, 30, 30, 1, 0, Number(tap)), key(beat, 0, 0, 1, 0, Number(tap)), key(beat + 0.3, 0, 12, 1, 0, Number(tap)), key(beat + 0.7, 30, 30, 1, 0, 0)] });
  layers.push({ id: "estado", frames: [key(0), key(beat), key(beat + 0.35, 0, -10, 1.07), key(beat + 0.8)] });
  return layers;
}

export function layerState(layer: MotionLayer, time: number): MotionKeyframe {
  const frames = layer.frames;
  const first = frames[0];
  if (time <= first.t) return first;
  const end = frames.at(-1) ?? first;
  if (time >= end.t) return end;
  const index = frames.findIndex((frame) => frame.t > time);
  const a = frames[index - 1]; const b = frames[index];
  const u = ease(Math.max(0, Math.min(1, (time - a.t) / Math.max(0.001, b.t - a.t))));
  const lerp = (x: number, y: number) => x + (y - x) * u;
  return { t: time, x: lerp(a.x, b.x), y: lerp(a.y, b.y), scale: lerp(a.scale, b.scale), rotation: lerp(a.rotation, b.rotation), opacity: lerp(a.opacity, b.opacity) };
}

function escape(text: string) { return text.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[char] ?? ""); }
function lines(text: string, width: number): string[] {
  const result: string[] = []; let line = "";
  for (const word of text.split(/\s+/)) {
    if (`${line} ${word}`.trim().length > width && line) { result.push(line); line = ""; }
    line = `${line} ${word}`.trim();
  }
  if (line) result.push(line);
  return result.slice(0, 4);
}
function text(content: string, x: number, y: number, size: number, fill = "#211830", width = 28) {
  return `<text x="${x}" y="${y}" font-family="Verdana, sans-serif" font-size="${size}" font-weight="700" fill="${fill}">${lines(content, width).map((line, i) => `<tspan x="${x}" dy="${i ? size * 1.35 : 0}">${escape(line)}</tspan>`).join("")}</text>`;
}

export function motionSvg(scene: MotionScene, environment: MotionPlan["entorno"], time: number, width = 540, height = 960, part: "full" | "plate" | "overlay" = "full"): string {
  const states = new Map(motionLayers(scene).map((layer) => [layer.id, layerState(layer, time)]));
  const group = (id: string, body: string, cx = 270, cy = 490) => {
    const s = states.get(id) ?? key(0);
    return `<g data-layer="${id}" opacity="${s.opacity}" transform="translate(${s.x} ${s.y}) translate(${cx} ${cy}) rotate(${s.rotation}) scale(${s.scale}) translate(${-cx} ${-cy})">${body}</g>`;
  };
  const after = scene.accion === "registro" && time >= scene.beat + 0.25;
  const elapsed = (time - scene.beat) * scene.ritmo;
  const active = elapsed > 0 && elapsed < 1.65;
  const relieved = (scene.accion === "respuesta" || scene.actuacion === "alivio") && elapsed >= 0;
  const surprised = ["sorpresa", "incredulidad"].includes(scene.actuacion) && active;
  let gaze = 0;
  if (active) gaze = elapsed < 0.8 ? 7 : -7;
  const eye = surprised ? 7 : 4.5;
  const brow = surprised ? -7 * scene.intensidad : 0;
  const background = `<rect width="540" height="960" fill="#f6efdf"/><rect y="575" width="540" height="385" fill="#eadbc2"/><rect x="42" y="290" width="456" height="12" rx="6" fill="#bda481"/><rect x="65" y="240" width="56" height="50" rx="6" fill="#cfb4de"/><rect x="145" y="215" width="45" height="75" rx="6" fill="#a1bc9d"/><rect x="395" y="230" width="66" height="60" rx="6" fill="#e0ba69"/>${environment === "local" ? text("TU NEGOCIO", 65, 192, 15, "#76654e") : text("TU ESPACIO", 65, 192, 15, "#76654e")}`;
  const breath = relieved ? Math.sin(Math.min(1, Math.max(0, elapsed) / 1.4) * Math.PI) * 5 : 0;
  const actor = `<path d="M147 607 Q148 ${463 + breath} 212 466 Q290 ${465 + breath} 304 608Z" fill="#fffaf0"/><path d="M168 508L190 478H252L276 508V612H168Z" fill="#6d3fe6"/><path d="M187 477L191 548M252 477L249 548" stroke="#d7c6ff" stroke-width="8"/><rect x="202" y="430" width="40" height="53" rx="15" fill="#bf805b"/><ellipse cx="220" cy="389" rx="55" ry="67" fill="#d99b72"/><path d="M166 388Q148 313 214 309Q283 300 278 384L259 352Q228 374 187 348Z" fill="#352735"/><path d="M190 ${374 + brow}L209 ${373 - brow / 3}M230 ${373 - brow / 3}L248 ${374 + brow}" stroke="#352735" stroke-width="4" stroke-linecap="round"/><ellipse cx="201" cy="389" rx="9" ry="${eye + 4}" fill="#fffaf0"/><ellipse cx="239" cy="389" rx="9" ry="${eye + 4}" fill="#fffaf0"/><circle cx="${201 + gaze}" cy="389" r="4" fill="#211830"/><circle cx="${239 + gaze}" cy="389" r="4" fill="#211830"/>${surprised ? '<ellipse cx="221" cy="424" rx="7" ry="10" fill="#844e41"/>' : `<path d="M207 420Q221 ${relieved ? 443 : 430} 236 420" fill="none" stroke="#844e41" stroke-width="4" stroke-linecap="round"/>`}<path d="M165 512Q132 550 167 562L277 547" fill="none" stroke="#d99b72" stroke-width="24" stroke-linecap="round"/>`;
  const prop = `<rect x="272" y="493" width="114" height="85" rx="9" fill="#f2c44f"/><path d="M272 519H386M323 494V535" stroke="#b38c2f" stroke-width="4"/>`;
  const hand = `<path d="M562 554L405 554L365 539Q346 532 347 548L365 570L425 579L562 588Z" fill="#e5ac86"/>`;
  const vibration = elapsed > 0 && elapsed < 0.4 ? Math.sin(elapsed * 48) * 3 * scene.intensidad * (1 - elapsed / 0.4) : 0;
  const card = `<g transform="translate(${vibration} 0)"><rect x="55" y="75" width="430" height="112" rx="20" fill="${relieved ? "#541bce" : "#ffffff"}" stroke="#ded1c0" stroke-width="2"/><circle cx="85" cy="105" r="9" fill="#b998fc"/>${text(scene.mensaje || scene.titulo, 105, 110, 19, relieved ? "#ffffff" : "#211830", 26)}</g>`;
  const counter = `<rect x="315" y="335" width="168" height="126" rx="20" fill="#fffaf0" stroke="#d5c6b0" stroke-width="2"/>${text("ESTADO", 339, 365, 12, "#76654e")}${text(String(after ? scene.despues : scene.antes), 340, 426, 50, "#541bce")}${after ? '<path d="M428 405l11 11 21-26" fill="none" stroke="#348260" stroke-width="7" stroke-linecap="round"/>' : ""}`;
  const finger = `<path d="M465 515L434 468L429 429Q425 416 416 423Q410 426 414 448L415 477L397 466Q384 464 387 479L415 521Z" fill="#d99b72" stroke="#b77755" stroke-width="2"/>`;
  const rewind = scene.accion === "rebobinado" ? `<path d="M105 665l-22 16 22 16ZM130 665l-22 16 22 16Z" fill="#541bce"/>${text("VOLVAMOS", 151, 688, 21, "#541bce")}` : "";
  const gesture = '<path d="M292 510Q293 458 245 443L230 431" fill="none" stroke="#d99b72" stroke-width="19" stroke-linecap="round"/>';
  let plate = group("fondo", background) + group("personaje", actor) + group("gesto", gesture) + group("objeto", prop, 329, 536) + group("mano", hand, 400, 554) + '<rect x="25" y="599" width="490" height="35" rx="9" fill="#bd9671"/>' + group("dedo", finger, 425, 465);
  let overlays = group("estado", counter, 398, 398) + group("tarjeta", card, 270, 130) + rewind + text(scene.titulo, 50, 740, 25, "#211830", 26) + text(STUDIO_NAME, 50, 920, 12, "#76654e");
  if (part === "overlay") plate = "";
  if (part === "plate") { overlays = ""; plate = plate.replace(/<text[\s\S]*?<\/text>/g, ""); }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 540 960">${plate}${overlays}</svg>`;
}
