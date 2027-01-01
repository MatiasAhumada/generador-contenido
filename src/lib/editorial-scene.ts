import type { CartoonAnimation } from "@/schemas/automatic-short.schema";

const ease = (n: number) => { const x = Math.max(0, Math.min(1, n)); return x * x * (3 - 2 * x); };
const xml = (value: string) => value.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c] ?? "");
const ink = "#172d35";

function set(scene: CartoonAnimation) {
  const entries = scene.elenco.map(actor => ({ actor, design: scene.personajes.find(person => person.id === actor.personaje) })).filter(row => row.design != null);
  const hero = entries.find(row => !row.actor.movil) ?? entries[0];
  return { entries, hero };
}

function room(scene: CartoonAnimation) {
  const sceneProps = scene.direccion?.escenografia ?? [];
  const fixtures = sceneProps.map(({ elemento, lado }) => {
    const x = { izquierda: 115, centro: 270, derecha: 425 }[lado];
    if (elemento === "espejo" || elemento === "ventana") return `<g transform="translate(${x} 284)"><rect x="-82" y="-124" width="164" height="206" rx="16" fill="${elemento === "espejo" ? "#b3c9c0" : "#85aeb0"}" stroke="${ink}" stroke-width="8"/><path d="M-60 -93 L42 -108 L-25 57" fill="#e4f0d5" opacity=".45"/></g>`;
    if (elemento === "puerta") return `<path d="M${x - 72} 170h144v568h-144z" fill="#386b68" stroke="${ink}" stroke-width="9"/>`;
    if (elemento === "estante") return `<path d="M${x - 80} 290h160M${x - 80} 404h160M${x - 80} 520h160" stroke="${ink}" stroke-width="11"/><path d="M${x - 70} 305h50v75h-50z M${x + 8} 424h58v74h-58z" fill="#b68156" stroke="${ink}" stroke-width="5"/>`;
    if (elemento === "reloj") return `<circle cx="${x}" cy="234" r="42" fill="#f6dfac" stroke="${ink}" stroke-width="8"/><path d="M${x} 234v-22l14 10" stroke="${ink}" stroke-width="5" fill="none"/>`;
    if (elemento === "planta") return `<path d="M${x - 38} 640h76l-11 100h-54z" fill="#bd6b4b" stroke="${ink}" stroke-width="6"/><path d="M${x} 650q-70 -80 -24 -125M${x} 650q65 -95 29 -143" stroke="#416d57" stroke-width="18" fill="none"/>`;
    return `<path d="M${x - 110} 716h220v55h-220z" fill="#76584c" stroke="${ink}" stroke-width="8"/>`;
  }).join("");
  return `<defs><pattern id="grain" width="11" height="13" patternUnits="userSpaceOnUse"><circle cx="2" cy="3" r="1.2" fill="#23433d" opacity=".22"/><circle cx="7" cy="10" r=".8" fill="#a76541" opacity=".18"/></pattern><radialGradient id="lamp"><stop stop-color="#ffdc88" stop-opacity=".62"/><stop offset="1" stop-color="#ffdc88" stop-opacity="0"/></radialGradient></defs>
    <g data-layer="fondo"><rect width="540" height="960" fill="#eadcc5"/><path d="M0 0h540v742H0z" fill="${scene.fondo}" opacity=".55"/><path d="M0 0h105v746H0z M435 0h105v746H435z" fill="#244b4c" opacity=".44"/><path d="M0 180L130 228v518H0z M540 180L410 228v518h130z" fill="#1d3e42" opacity=".24"/><ellipse cx="270" cy="160" rx="245" ry="360" fill="url(#lamp)"/><path d="M270 0v80" stroke="${ink}" stroke-width="8"/><path d="M213 90h114l-28 53h-58z" fill="#d69b59" stroke="${ink}" stroke-width="7"/>${fixtures}<path d="M0 742h540v218H0z" fill="${scene.suelo}"/><path d="M0 742h540" stroke="${ink}" stroke-width="9"/><rect width="540" height="960" fill="url(#grain)" opacity=".55"/></g>`;
}

function figure(scene: CartoonAnimation, row: ReturnType<typeof set>["entries"][number], time: number, x: number, y: number, size: number, profile = false) {
  const d = row.design!; const a = row.actor;
  const rhythm = scene.direccion?.ritmo;
  const action = ease((time - (rhythm?.accion_s ?? .6)) / Math.max(.3, (rhythm?.reaccion_s ?? 1.7) - (rhythm?.accion_s ?? .6)));
  const reaction = ease((time - (rhythm?.reaccion_s ?? 1.7)) / 1.1);
  const surprise = a.gesto === "sorpresa" ? 1 : 0;
  const smile = a.gesto === "sonreir" ? 1 : 0;
  const gaze = a.mirada === "otro" ? 7 * reaction : a.mirada === "objeto" ? -5 * reaction : 0;
  const lean = (surprise ? -5 : a.gesto === "mostrar" ? 4 : 1) * action + Math.sin(time * 2) * .45;
  let lift = 0;
  if (scene.arte === "caricatura") {
    if (a.gesto === "mostrar" || a.gesto === "senalar") lift = -74 * action;
    if (a.gesto === "sorpresa") lift = -115 * reaction;
    if (a.gesto === "pensar") lift = -45 * reaction;
  }
  const headShape = d.altura === "alta" ? "M-53 -92Q-63 -165 0 -177Q67 -164 54 -92Q48 -34 0 -29Q-49 -37 -53 -92Z" : "M-58 -98Q-58 -165 0 -170Q65 -158 57 -96Q53 -38 0 -32Q-54 -39 -58 -98Z";
  const hair = d.accesorio === "gorro" ? `<path d="M-61 -145Q-10 -213 56 -150L57 -125H-62Z" fill="${d.pelo}" stroke="${ink}" stroke-width="8"/>` : `<path d="M-58 -132Q-56 -207 -4 -193Q54 -211 61 -129Q30 -155 7 -151Q-26 -115 -58 -132Z" fill="${d.pelo}" stroke="${ink}" stroke-width="8"/>`;
  const mouth = surprise ? `<ellipse cx="0" cy="-58" rx="8" ry="${5 + 8 * reaction}" fill="${ink}"/>` : `<path d="M-15 -57Q0 ${smile ? -35 - 8 * reaction : -52 + 3 * reaction} 15 -57" fill="none" stroke="${ink}" stroke-width="5" stroke-linecap="round"/>`;
  const headInk = `<path d="M-54 -119q-22 -14 -19 18q4 21 20 20M55 -119q23 -12 19 18q-3 21 -20 20" fill="${d.piel}" stroke="${ink}" stroke-width="7"/><path d="M-46 -85q14 32 37 35q-21 9 -40 -11z" fill="#5b453a" opacity=".2"/><path d="M37 -65q-7 19 -24 24" stroke="${ink}" stroke-width="3" fill="none" opacity=".42"/>`;
  const clothingInk = `<path d="M-62 -23q-9 53 -9 124M61 -23q9 53 9 124" fill="none" stroke="${ink}" stroke-width="4" opacity=".5"/><path d="M-29 -31L0 -6L30 -31" fill="none" stroke="#f5d5ad" stroke-width="9"/><path d="M-40 23q40 17 81 0v77q-40 19 -81 0z" fill="${d.ropa}" stroke="${ink}" stroke-width="4" opacity=".82"/><circle cx="-21" cy="32" r="3.5" fill="#f4d9a9"/><circle cx="21" cy="32" r="3.5" fill="#f4d9a9"/>`;
  return `<g data-character="${xml(d.id)}" transform="translate(${x} ${y}) scale(${size}) rotate(${lean})"><ellipse cx="0" cy="174" rx="94" ry="18" fill="${ink}" opacity=".2"/>
    <path d="M-53 43L-58 166M53 43L58 166" stroke="${ink}" stroke-width="29" stroke-linecap="round"/><path d="M-50 42L-54 155M50 42L54 155" stroke="#3f5054" stroke-width="19" stroke-linecap="round"/>
    <path d="M-78 -24Q-57 -53 -26 -44L0 -36L30 -44Q66 -49 78 -21L94 100Q0 135 -94 100Z" fill="${d.ropa}" stroke="${ink}" stroke-width="10" stroke-linejoin="round"/>${clothingInk}
    <path d="M-67 -12Q-98 27 -86 67M67 -12Q96 22 ${83 - lift * .4} ${67 + lift}" stroke="${ink}" stroke-width="27" fill="none" stroke-linecap="round"/><path d="M-67 -12Q-98 27 -86 67M67 -12Q96 22 ${83 - lift * .4} ${67 + lift}" stroke="${d.piel}" stroke-width="19" fill="none" stroke-linecap="round"/>
    <g data-pose="rostro" transform="translate(${gaze} ${-4 * reaction}) rotate(${(profile ? 5 : -3) * reaction})"><path d="${headShape}" fill="${d.piel}" stroke="${ink}" stroke-width="9"/>${headInk}${hair}
    <path d="M-40 -105Q-27 ${-112 - 15 * reaction * surprise} -12 -103M13 -103Q30 ${-112 - 13 * reaction * surprise} 42 -104" fill="none" stroke="${ink}" stroke-width="7" stroke-linecap="round"/>
    <ellipse cx="-27" cy="-86" rx="${7 + 2 * reaction * surprise}" ry="${8 + 3 * reaction * surprise}" fill="#f7efe1"/><ellipse cx="28" cy="-86" rx="${7 + 2 * reaction * surprise}" ry="${8 + 3 * reaction * surprise}" fill="#f7efe1"/><circle cx="${-27 + gaze * .35}" cy="-85" r="4.5" fill="${ink}"/><circle cx="${28 + gaze * .35}" cy="-85" r="4.5" fill="${ink}"/>
    <path d="M0 -78l-4 17 10 3" fill="none" stroke="${ink}" stroke-width="4"/>${d.accesorio === "barba" ? `<path d="M-22 -62q11 -11 22 0q11 -11 22 0q-9 12 -22 6q-13 6 -22 -6Z" fill="${d.pelo}"/>` : ""}${d.accesorio === "anteojos" ? `<path d="M-48 -105h39v31h-39zM9 -105h39v31H9zM-9 -88H9" fill="none" stroke="${ink}" stroke-width="5"/>` : ""}${mouth}</g></g>`;
}

function handheld(scene: CartoonAnimation, row: ReturnType<typeof set>["entries"][number], time: number, side: "left" | "right") {
  const d = row.design!; const a = row.actor; const entering = ease((time - (scene.direccion?.ritmo.anticipacion_s ?? .18)) / .75);
  const x = side === "left" ? 22 : 518; const sign = side === "left" ? 1 : -1;
  const phoneX = side === "left" ? 145 : 395;
  const lift = 155 * (1 - entering) + Math.sin(Math.PI * entering) * 7;
  return `<g data-character="${xml(d.id)}" data-layer="primer-plano" transform="translate(${x} 690)"><path d="M${-sign * 150} 175Q${sign * 8} -120 ${sign * 79} -40Q${sign * 104} 19 ${sign * 151} 175Z" fill="${d.ropa}" stroke="${ink}" stroke-width="11"/><path d="M${-sign * 41} -110Q${sign * 32} -192 ${sign * 75} -105Q${sign * 96} -29 ${sign * 25} -20Z" fill="${d.piel}" stroke="${ink}" stroke-width="10"/><path d="M${-sign * 39} -125Q${sign * 23} -203 ${sign * 70} -118" fill="none" stroke="${d.pelo}" stroke-width="27"/><path d="M${sign * 48} 28Q${sign * 93} 9 ${sign * (phoneX - x)} ${-89 - lift}" fill="none" stroke="${ink}" stroke-width="31" stroke-linecap="round"/><path d="M${sign * 48} 28Q${sign * 93} 9 ${sign * (phoneX - x)} ${-89 - lift}" fill="none" stroke="${d.piel}" stroke-width="21" stroke-linecap="round"/>
    <g data-prop="movil" transform="translate(${phoneX - x} ${-170 + lift}) rotate(${side === "left" ? -8 : 8})"><rect x="-48" y="-80" width="96" height="151" rx="15" fill="${ink}"/><rect x="-40" y="-70" width="80" height="126" rx="8" fill="#e8ead8"/><text x="0" y="2" text-anchor="middle" fill="${ink}" font-size="27" font-family="Arial,sans-serif" font-weight="900">${xml(a.movil ?? "")}</text></g></g>`;
}

function prop(scene: CartoonAnimation, time: number) {
  const kind = scene.direccion?.utileria ?? "ninguna";
  if (kind === "ninguna") return "";
  const progress = ease((time - (scene.direccion?.ritmo.accion_s ?? .6)) / 1.3);
  const text = scene.estado_antes !== scene.estado_despues && progress > .55 ? scene.estado_despues : scene.estado_antes;
  const short = xml(text.slice(0, 25));
  if (kind === "agenda" || kind === "documento") return `<g data-object="${kind}" transform="translate(270 ${735 - 50 * progress}) rotate(${-5 + 6 * progress})"><path d="M-142 -85Q0 -100 142 -85V105Q0 82 -142 105Z" fill="#f6e5bf" stroke="${ink}" stroke-width="10"/><path d="M-110 -38h220M-110 10h220M-110 58h220" stroke="#9c947b" stroke-width="4"/><text text-anchor="middle" y="8" font-size="24" font-weight="800" font-family="Arial,sans-serif" fill="${ink}">${short}</text></g>`;
  if (kind === "pantalla" || kind === "telefono") return `<g data-object="${kind}" transform="translate(270 ${735 - 60 * progress}) rotate(${-6 + 8 * progress})"><rect x="-130" y="-105" width="260" height="190" rx="17" fill="${ink}"/><rect x="-119" y="-94" width="238" height="166" rx="8" fill="#e8ead8"/><text text-anchor="middle" y="0" font-size="23" font-weight="800" font-family="Arial,sans-serif" fill="${ink}">${short}</text></g>`;
  return `<g data-object="${kind}" transform="translate(${270 + 42 * progress} 690)"><path d="M-110 -74h220v142h-220z" fill="#d89a52" stroke="${ink}" stroke-width="10"/><text text-anchor="middle" y="8" font-size="22" font-weight="800" font-family="Arial,sans-serif" fill="${ink}">${short}</text></g>`;
}

function cartoonStage(scene: CartoonAnimation, time: number) {
  const { entries } = set(scene);
  const progress = ease((time - (scene.direccion?.ritmo.accion_s ?? .6)) / 1.2);
  const figures = entries.map((row, index) => {
    if (entries.length === 1) return figure(scene, row, time, 203, 413, 1.07);
    return figure(scene, row, time, 110 + index * 320 / (entries.length - 1), 376, .76);
  });
  const object = prop(scene, time).replace(/<text\b[^>]*>[\s\S]*?<\/text>/gu, "");
  let center = 270;
  let baseline = 527;
  let scale = .61;
  if (entries.length === 1) {
    center = 358;
    baseline = 469;
  }
  if (!entries.length) {
    baseline = 425;
    scale = 1.04;
  }
  if (scene.cambio === "se_mueve") center += 62 * (progress - .5);
  if (scene.cambio === "aparece") scale *= .2 + .8 * progress;
  if (scene.cambio === "desaparece") scale *= 1 - .8 * progress;
  return `${figures.join("")}<g transform="translate(${center} ${baseline}) scale(${scale}) translate(-270 -700)">${object}</g>`;
}

function localShadow(local: boolean) {
  return local ? "" : `<path d="M0 948Q270 913 540 948v12H0z" fill="${ink}" opacity=".18"/>`;
}

function editorialStage(scene: CartoonAnimation, time: number) {
  if (scene.arte === "caricatura") return cartoonStage(scene, time);
  const { entries, hero } = set(scene);
  const phoneActors = entries.filter(row => row.actor.movil && row !== hero);
  const duel = phoneActors.length >= 2 && hero;
  return duel ? `${figure(scene, hero, time, 270, 645, 1.72)}${prop(scene, time)}${handheld(scene, phoneActors[0], time, "left")}${handheld(scene, phoneActors[1], time, "right")}` : `${entries.map((row, index) => figure(scene, row, time, entries.length === 1 ? 270 : 90 + index * 360 / Math.max(1, entries.length - 1), 690, entries.length > 3 ? .75 : entries.length > 1 ? 1.08 : 1.55)).join("")}${prop(scene, time)}`;
}

export function editorialSvg(scene: CartoonAnimation, time: number, width = 540, height = 960, applyCamera = true, backgroundOnly = false) {
  const local = scene.arte === "caricatura";
  let bg = room(scene);
  if (local) bg = "";
  if (backgroundOnly) return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 540 960">${bg}</svg>`;
  const camera = scene.direccion?.camara;
  const move = camera && camera.movimiento !== "fija" ? ease((time - camera.inicio_s) / Math.max(.2, camera.fin_s - camera.inicio_s)) : 0;
  const zoom = applyCamera && camera ? 1 + (camera.plano === "detalle" ? .08 : camera.plano === "medio" ? .03 : 0) + camera.intensidad * move : 1;
  const shift = applyCamera && camera?.movimiento === "panear" ? 25 * move : 0;
  const stage = editorialStage(scene, time);
  const fade = scene.corte === "fundido" ? `<rect width="540" height="960" fill="${ink}" opacity="${1 - ease(time / .18)}"/>` : "";
  const shadow = localShadow(local);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 540 960" role="img" aria-label="${xml(scene.accion)}"><g data-camera="${camera?.movimiento ?? "fija"}" transform="translate(${270 + shift} 480) scale(${zoom}) translate(-270 -480)">${bg}${stage}${shadow}</g>${fade}</svg>`;
}
