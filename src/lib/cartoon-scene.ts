import type { CartoonAnimation } from "@/schemas/automatic-short.schema";
import { editorialSvg } from "./editorial-scene";

const ease = (value: number) => { const t = Math.min(1, Math.max(0, value)); return t * t * (3 - 2 * t); };
const safe = (value: string) => value.replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[character] ?? "");
function split(text: string, length = 18) {
  const lines: string[] = []; let line = "";
  for (const word of text.split(/\s+/)) { if ((line + " " + word).trim().length > length && line) { lines.push(line); line = ""; } line = (line + " " + word).trim(); }
  if (line) lines.push(line);
  return lines.slice(0, 3);
}
function label(lines: string[], x: number, y: number, size: number, color = "#302438") {
  return `<text x="${x}" y="${y}" text-anchor="middle" font-family="Arial,sans-serif" font-size="${size}" font-weight="700" fill="${color}">${lines.map((line, i) => `<tspan x="${x}" dy="${i ? size * 1.17 : 0}">${safe(line)}</tspan>`).join("")}</text>`;
}
function person(scene: CartoonAnimation, index: number, time: number) {
  const actor = scene.elenco[index]; const design = scene.personajes.find(row => row.id === actor.personaje);
  if (!design) return "";
  const count = scene.elenco.length;
  const side = (count === 3 ? { izquierda: 106, centro: 255, derecha: 400 } : { izquierda: 125, centro: 270, derecha: 415 })[actor.lado];
  const sameSide = scene.elenco.slice(0, index).filter(row => row.lado === actor.lado).length;
  const base = count <= 3 ? side + (sameSide ? (sameSide % 2 ? 42 : -42) : 0) : 65 + index * 410 / Math.max(1, count - 1);
  const spread = count > 3 ? .72 : count === 3 ? 1.17 : 1.16;
  const height = design.altura === "baja" ? .86 : design.altura === "alta" ? 1.12 : 1;
  const faceWidth = design.accesorio === "barba" ? 51 : design.accesorio === "gorro" ? 44 : design.altura === "baja" ? 49 : 46;
  const faceHeight = design.altura === "alta" ? 63 : design.altura === "baja" ? 54 : 59;
  const silhouette = [...design.id + design.nombre].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % 3;
  const shoulder = design.altura === "alta" ? 45 : design.altura === "baja" ? 36 : 39;
  const arrival = ease(time / .52);
  const offset = actor.entrada === "izquierda" ? -85 * (1 - arrival) : actor.entrada === "derecha" ? 85 * (1 - arrival) : 0;
  const steps = actor.entrada === "presente" ? 0 : Math.sin(time * 20) * (1 - arrival) * 4;
  const rhythm = scene.direccion?.ritmo;
  const anticipationStart = rhythm?.anticipacion_s ?? .18;
  const actionStart = rhythm?.accion_s ?? .62;
  const reactionStart = rhythm?.reaccion_s ?? 1.56;
  const closeStart = rhythm?.cierre_s ?? 3.08;
  const anticipation = ease((time - anticipationStart) / Math.max(.2, actionStart - anticipationStart));
  const action = ease((time - actionStart) / Math.max(.25, reactionStart - actionStart));
  const reaction = ease((time - reactionStart) / Math.max(.35, closeStart - reactionStart));
  const settle = ease((time - closeStart) / Math.max(.25, 5 - closeStart));
  const showing = actor.gesto === "mostrar" || actor.gesto === "senalar";
  const surprised = actor.gesto === "sorpresa";
  const rightRaise = (actor.movil || showing ? 1 : surprised ? .5 : .12) * action * (1 - .08 * settle);
  const leftRaise = (surprised ? .42 : actor.gesto === "asentir" ? .18 : 0) * reaction;
  const lean = (showing ? -5 : surprised ? 8 : 2) * action * (1 - .5 * settle) + Math.sin(time * 2.6) * .35;
  const bounce = steps + Math.sin(time * Math.PI * 1.55) * 1.8 + (surprised ? -5 : 2) * Math.sin(Math.PI * reaction) - 2 * settle;
  const rightElbow = { x: 65 - 6 * rightRaise, y: -10 - 26 * rightRaise };
  const rightHand = { x: 78 - 18 * rightRaise, y: 43 - 139 * rightRaise };
  const leftElbow = { x: -66 + 5 * leftRaise, y: -13 - 19 * leftRaise };
  const leftHand = { x: -74 + 13 * leftRaise, y: 42 - 96 * leftRaise };
  const eyes = (actor.mirada === "objeto" ? 5 : actor.mirada === "otro" ? index % 2 ? 4 : -4 : 0) * reaction;
  const hair = design.accesorio === "gorro" ? `<path d="M-49 -100 Q0 -151 49 -100 L51 -88 L-51 -88Z" fill="${design.pelo}" stroke="#272333" stroke-width="5"/><path d="M-54 -89 Q0 -74 54 -89" stroke="${design.pelo}" stroke-width="13" fill="none"/>` : silhouette === 0 ? `<path d="M-48 -91 Q-55 -143 -16 -145 Q-1 -158 21 -143 Q59 -140 49 -88 L42 -72 Q22 -102 6 -99 Q-21 -78 -48 -91Z" fill="${design.pelo}" stroke="#272333" stroke-width="5"/>` : silhouette === 1 ? `<path d="M-48 -92 Q-34 -153 2 -144 Q52 -145 49 -86 Q38 -110 24 -117 Q6 -92 -12 -112 Q-28 -88 -48 -92Z" fill="${design.pelo}" stroke="#272333" stroke-width="5"/>` : `<path d="M-43 -98 Q-35 -141 -9 -139 Q12 -154 35 -130 Q52 -112 45 -83 Q18 -109 2 -111 Q-22 -108 -43 -98Z" fill="${design.pelo}" stroke="#272333" stroke-width="5"/>`;
  const beard = design.accesorio === "barba" ? `<path d="M-25 -45 Q0 -11 25 -45 Q17 -15 0 -11 Q-17 -15 -25 -45Z" fill="${design.pelo}"/>` : "";
  const glasses = design.accesorio === "anteojos" ? `<path d="M-31 -70h24v17h-24zM7 -70h24v17H7zM-7 -62H7" fill="none" stroke="#2F2D3E" stroke-width="4"/>` : "";
  const phone = actor.movil ? `<g data-prop="movil" transform="translate(${rightHand.x} ${rightHand.y}) rotate(${-12 + 14 * rightRaise})"><rect x="-34" y="-96" width="68" height="103" rx="10" fill="#263441" stroke="#19232D" stroke-width="4"/><rect x="-28" y="-88" width="56" height="80" rx="4" fill="#EAF9F2"/><circle cy="-1" r="3" fill="#A8B7B1"/>${label([actor.movil], 0, -50, 20, "#243F3B")}</g>` : "";
  return `<g data-character="${safe(design.id)}" transform="translate(${base + offset} ${555 + bounce}) scale(${spread * height}) rotate(${lean})" aria-label="${safe(design.nombre)}">
    <ellipse cy="103" rx="58" ry="13" fill="#372937" opacity=".15"/>
    <path d="M-24 8 L-27 97 M24 8 L27 97" stroke="#303447" stroke-width="25" stroke-linecap="round"/>
    <path d="M-${shoulder + silhouette * 3} -61 Q0 -${89 + silhouette * 2} ${shoulder + silhouette * 3} -61 Q${55 + silhouette * 4} -19 ${shoulder + 8} 17 Q0 ${silhouette === 1 ? 43 : 34} -${shoulder + 8} 17 Q-${55 + silhouette * 4} -20 -${shoulder + silhouette * 3} -61Z" fill="${design.ropa}" stroke="#272333" stroke-width="7" stroke-linejoin="round"/>
    <path d="M-23 -54 L0 -36 L23 -54" stroke="#F8E6D1" stroke-width="5" fill="none"/>
    <g data-arm="left"><path d="M-37 -43 Q${leftElbow.x} ${leftElbow.y} ${leftHand.x} ${leftHand.y}" stroke="${design.piel}" stroke-width="20" stroke-linecap="round" fill="none"/><circle cx="${leftHand.x}" cy="${leftHand.y}" r="10" fill="${design.piel}"/></g>
    <g data-arm="right"><path d="M37 -43 Q${rightElbow.x} ${rightElbow.y} ${rightHand.x} ${rightHand.y}" stroke="${design.piel}" stroke-width="20" stroke-linecap="round" fill="none"/>${phone}<circle cx="${rightHand.x}" cy="${rightHand.y}" r="11" fill="${design.piel}"/></g>
    <g data-pose="cabeza" transform="translate(${eyes * .26} ${-2 * reaction}) rotate(${(surprised ? -4 : showing ? 3 : 1) * reaction})">
    <ellipse cy="-67" rx="${faceWidth + silhouette * 2}" ry="${faceHeight}" fill="${design.piel}" stroke="#272333" stroke-width="6"/>
    <ellipse cx="-45" cy="-61" rx="6" ry="11" fill="${design.piel}" stroke="#272333" stroke-width="4"/><ellipse cx="45" cy="-61" rx="6" ry="11" fill="${design.piel}" stroke="#272333" stroke-width="4"/>
    ${hair}${beard}${glasses}
    <path d="M${eyes * .35} -55 q${silhouette === 1 ? 9 : 5} 8 1 13" stroke="#814C3E" stroke-width="2.5" fill="none"/>
    <ellipse cx="${-17 + eyes}" cy="-66" rx="${surprised ? 4 + 2 * reaction : 4}" ry="${surprised ? 4 + 3 * reaction : 4}" fill="#211C28"/><ellipse cx="${17 + eyes}" cy="-66" rx="${surprised ? 4 + 2 * reaction : 4}" ry="${surprised ? 4 + 3 * reaction : 4}" fill="#211C28"/>
    <path d="M-27 -82 Q-16 ${-83 - 11 * anticipation - 4 * reaction} -7 -81 M7 -81 Q17 ${-83 - 11 * anticipation - 4 * reaction} 27 -82" stroke="${design.pelo}" stroke-width="4" fill="none"/>
    ${surprised ? `<ellipse cx="0" cy="-35" rx="${8 + 3 * reaction}" ry="${4 + 9 * reaction}" fill="#6F3541"/>` : `<path d="M-13 -41 Q0 ${actor.gesto === "sonreir" ? -19 - 6 * reaction : -36 + 5 * reaction} 13 -41" stroke="#6F3541" stroke-width="3" fill="none"/>`}
    </g>
  </g>`;
}

function scenery(scene: CartoonAnimation) {
  if (!scene.direccion) return /barber|peluquer/i.test(scene.lugar) ? `<rect x="88" y="200" width="364" height="205" rx="26" fill="#FFF9EE" opacity=".64"/><rect x="101" y="213" width="338" height="179" rx="22" fill="${scene.fondo}" stroke="#A88A85" stroke-width="10"/>` : `<path d="M90 240 Q270 150 450 240" stroke="#FFF9EE" stroke-width="18" fill="none" opacity=".45"/>`;
  return scene.direccion.escenografia.map(({ elemento, lado }) => {
    const x = { izquierda: 112, centro: 270, derecha: 428 }[lado];
    if (elemento === "espejo") return `<rect x="${x - 76}" y="208" width="152" height="126" rx="16" fill="#F8F9F3" stroke="#7A6668" stroke-width="7"/><path d="M${x - 55} 231l45 -12" stroke="#fff" stroke-width="7" opacity=".7"/>`;
    if (elemento === "ventana") return `<rect x="${x - 90}" y="225" width="180" height="185" rx="15" fill="#BFDCE0" stroke="#FFF9EE" stroke-width="12"/><path d="M${x} 225v185 M${x - 90} 318h180" stroke="#FFF9EE" stroke-width="8"/>`;
    if (elemento === "estante") return `<path d="M${x - 92} 240v330 M${x + 92} 240v330 M${x - 92} 325h184 M${x - 92} 450h184" stroke="#705C55" stroke-width="11" fill="none"/><rect x="${x - 60}" y="275" width="39" height="45" rx="4" fill="#E8A56B"/><rect x="${x + 20}" y="380" width="54" height="65" rx="4" fill="#8C9EAD"/>`;
    if (elemento === "mostrador" || elemento === "mesa") return `<path d="M${x - 135} 710h270v42h-270z M${x - 105} 750v110 M${x + 105} 750v110" fill="#A77B67" stroke="#6D534C" stroke-width="7"/>`;
    if (elemento === "puerta") return `<rect x="${x - 82}" y="260" width="164" height="420" rx="8" fill="#BAA28C" stroke="#6D534C" stroke-width="10"/><circle cx="${x + 52}" cy="480" r="7" fill="#F7E4AE"/>`;
    if (elemento === "planta") return `<path d="M${x - 34} 610h68l-12 92h-44z" fill="#C88F72"/><path d="M${x} 600q-65 -110 -15 -130 M${x} 600q78 -115 23 -145 M${x} 600q-10 -140 0 -165" stroke="#5D8B67" stroke-width="17" fill="none"/>`;
    return `<circle cx="${x}" cy="272" r="49" fill="#FFF9EE" stroke="#81706D" stroke-width="8"/><path d="M${x} 272v-31 M${x} 272l24 14" stroke="#81706D" stroke-width="6" fill="none"/>`;
  }).join("");
}

function objectX(scene: CartoonAnimation) {
  if (scene.elenco.length !== 1) return 270;
  return scene.elenco[0].lado === "derecha" ? 160 : 380;
}

function cameraTransform(scene: CartoonAnimation, time: number, apply: boolean) {
  const camera = scene.direccion?.camara;
  if (!camera || !apply) return { opening: `<g data-camera="fija">`, closing: "</g>" };
  const count = scene.elenco.length;
  const focus = scene.elenco.find(actor => actor.personaje === camera.foco);
  const side = focus ? { izquierda: 125, centro: 270, derecha: 415 }[focus.lado] : 270;
  const objectFocus = camera.foco === "objeto";
  const phoneFocus = objectFocus && (scene.direccion?.utileria === "telefono" || /tel[eé]fono|celular/i.test(scene.objeto));
  const cx = phoneFocus ? objectX(scene) : count > 1 ? 270 : side;
  const cy = objectFocus ? 650 : 560;
  const movement = camera.movimiento === "fija" ? 0 : ease((time - camera.inicio_s) / (camera.fin_s - camera.inicio_s));
  const base = camera.plano === "abierto" ? 1 : camera.plano === "medio" ? 1.04 : 1.08;
  const zoom = Math.min(count > 1 ? 1.06 : 1.24, base + camera.intensidad * movement);
  const shift = camera.movimiento === "panear" && count <= 1 ?
    Math.max(-18, Math.min(18, (270 - side) * .12)) * movement * camera.intensidad / .18 : 0;
  return { opening: `<g data-camera="${camera.movimiento}" data-zoom="${zoom.toFixed(3)}" transform="translate(${shift + cx} ${cy}) scale(${zoom}) translate(${-cx} ${-cy})">`, closing: "</g>" };
}

function background(scene: CartoonAnimation) {
  const window = scene.direccion?.escenografia.some(entry => entry.elemento === "ventana");
  const tone = parseInt(scene.fondo.slice(1, 3), 16) < 150 ? "#8ECBD9" : "#F7C783";
  return `<defs><linearGradient id="story-light" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fff" stop-opacity=".26"/><stop offset="1" stop-color="#1d1830" stop-opacity=".13"/></linearGradient></defs>
    <g data-layer="fondo"><rect width="540" height="960" fill="${scene.fondo}"/><path d="M0 0h540v750H0z" fill="url(#story-light)"/><path d="M0 160L115 220V755H0z M540 160L425 220V755H540z" fill="#1d1830" opacity=".08"/>${window ? `<path d="M105 310L400 530L450 755H180Z" fill="${tone}" opacity=".2"/>` : `<path d="M400 0L540 0V470L345 740L210 740Z" fill="${tone}" opacity=".12"/>`}${scenery(scene)}</g><g data-layer="suelo"><path d="M0 755H540V960H0Z" fill="${scene.suelo}"/><path d="M0 755H540" stroke="#302438" stroke-width="5" opacity=".55"/><path d="M0 895Q270 860 540 895V960H0Z" fill="#1d1830" opacity=".07"/></g>`;
}

function foregroundLayer(scene: CartoonAnimation) {
  const left = scene.direccion?.escenografia.some(item => item.lado === "izquierda" && (item.elemento === "estante" || item.elemento === "puerta"));
  return `<g data-layer="primer-plano" pointer-events="none"><path d="M${left ? 0 : 540} 0 L${left ? 0 : 540} 960 L${left ? 24 : 516} 960 L${left ? 12 : 528} 0Z" fill="#2C2736" opacity=".36"/><path d="M0 936 Q270 893 540 936 V960H0Z" fill="#302536" opacity=".18"/></g>`;
}

export function cartoonSvg(scene: CartoonAnimation, time: number, width = 540, height = 960, applyCamera = true, backgroundOnly = false) {
  if (scene.arte === "editorial" || scene.arte === "caricatura") return editorialSvg(scene, time, width, height, applyCamera, backgroundOnly);
  if (backgroundOnly) return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 540 960">${background(scene)}</svg>`;
  const rhythm = scene.direccion?.ritmo;
  const actionStart = rhythm?.accion_s ?? 1.4;
  const reactionStart = rhythm?.reaccion_s ?? 2.65;
  const progress = ease((time - actionStart) / Math.max(.25, reactionStart - actionStart));
  const reveal = scene.cambio === "desaparece" ? 1 - progress : progress;
  const foreground = scene.cambio === "se_mueve" ? 30 * progress : 0;
  const visibleBefore = progress < .55;
  const state = visibleBefore ? scene.estado_antes : scene.estado_despues;
  const propType = scene.direccion?.utileria;
  const phoneObject = propType ? propType === "telefono" : /tel[eé]fono|celular/i.test(scene.objeto);
  const objectY = phoneObject ? 650 : scene.elenco.length ? 772 : 500;
  const agenda = propType ? propType === "agenda" : /agenda|turno|reserva|calendario/i.test(scene.objeto);
  const phonesAct = scene.elenco.some(actor => actor.movil);
  const phoneProp = `<g data-object="telefono" transform="translate(${objectX(scene) + foreground} ${objectY}) rotate(${-9 + 14 * progress})"><rect x="-75" y="-112" width="150" height="220" rx="20" fill="#263441" stroke="#18252D" stroke-width="7"/><rect x="-63" y="-98" width="126" height="185" rx="9" fill="#E7F7F4"/>${label(split(state, 13), 0, -10, 19, "#263D3A")}<circle cy="98" r="7" fill="#ADC0BA"/></g>`;
  const boxProp = `<g data-object="caja" transform="translate(${270 + foreground} ${objectY})"><path d="M-116 -63h232v122h-232z" fill="#E6B15D" stroke="#78563A" stroke-width="6"/><path d="M-116 -63l45 -38h232l-45 38z" fill="#F6D08A" stroke="#78563A" stroke-width="6"/><path d="M0 -63v122" stroke="#C68A45" stroke-width="6"/>${label(split(state, 16), 0, 12, 18)}</g>`;
  const paperProp = `<g data-object="documento" transform="translate(${270 + foreground} ${objectY}) rotate(${-5 + 5 * progress})"><path d="M-115 -95h230v190h-230z" fill="#FFF9EA" stroke="#7A6863" stroke-width="5"/><path d="M-89 -60h178 M-89 -35h178 M-89 50h178" stroke="#C5BDB1" stroke-width="4"/>${label(split(state, 18), 0, 14, 19)}</g>`;
  const screenProp = `<g data-object="pantalla" transform="translate(${270 + foreground} ${objectY})"><rect x="-135" y="-112" width="270" height="190" rx="13" fill="#263441" stroke="#1C2932" stroke-width="7"/><rect x="-120" y="-97" width="240" height="160" rx="3" fill="#E6F3EF"/>${label(split(state, 20), 0, -2, 21, "#243F3B")}<path d="M0 78v28 M-65 107h130" stroke="#263441" stroke-width="10"/></g>`;
  const object = (phonesAct && !propType) || propType === "ninguna" ? "" : phoneObject ? phoneProp : propType === "caja" ? boxProp : propType === "documento" ? paperProp : propType === "pantalla" ? screenProp : agenda ? `<g transform="translate(${270 + foreground} ${objectY}) rotate(${-3 + progress * 3})" opacity="${Math.max(.08, reveal)}"><path d="M-165 -88 Q-79 -100 -5 -79 L0 73 Q-84 61 -165 76Z" fill="#FFF9E9" stroke="#4B3543" stroke-width="5"/><path d="M0 -79 Q82 -100 165 -88 L165 76 Q79 61 0 73Z" fill="#FFF9E9" stroke="#4B3543" stroke-width="5"/><path d="M0 -82V75" stroke="#8C6B79" stroke-width="5"/><path d="M-142 -26H-24 M-142 18H-24 M24 -26H142 M24 18H142" stroke="#D9BFC5" stroke-width="3"/>${label(split(state, 18), 82, -47, 17)}<circle cx="-112" cy="-47" r="12" fill="#EAA064"/><circle cx="-78" cy="-47" r="12" fill="${progress < .55 ? "#EAA064" : "#76BA91"}"/></g>` : `<g transform="translate(${270 + foreground} ${objectY})" opacity="${Math.max(.08, reveal)}"><ellipse cy="68" rx="150" ry="18" fill="#483443" opacity=".16"/><path d="M-100 -68 Q0 -105 100 -68 L112 62 Q0 80 -112 62Z" fill="#F4D290" stroke="#483443" stroke-width="5"/>${label(split(scene.objeto, 20), 0, -32, 20)}${label(split(state, 20), 0, 9, 21)}</g>`;
  const cast = scene.elenco.map((_, index) => person(scene, index, time)).join("");
  const camera = cameraTransform(scene, time, applyCamera);
  const objectOpacity = scene.cambio === "aparece" ? progress : scene.cambio === "desaparece" ? 1 - progress : 1;
  const fade = scene.corte === "fundido" ? `<rect width="540" height="960" fill="#15131A" opacity="${(1 - ease(time / .22)).toFixed(3)}"/>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 540 960" role="img" aria-label="${safe(scene.accion)}">${camera.opening}${background(scene)}${cast}<g opacity="${objectOpacity}">${object}</g>${foregroundLayer(scene)}${camera.closing}${fade}</svg>`;
}
