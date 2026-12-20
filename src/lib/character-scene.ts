import type { VisualCard } from "@/schemas/visual-reference.schema";
import type { CharacterDirection } from "@/schemas/character-preview.schema";

const clamp = (n: number) => Math.max(0, Math.min(1, n));
const smooth = (n: number) => { const t = clamp(n); return t * t * (3 - 2 * t); };
export function characterPose(direction: CharacterDirection, time: number) {
  const t = direction.tiempos; const entering = clamp(time / t.entrada); const stop = smooth((time - t.entrada) / (t.frenada - t.entrada));
  const reaction = smooth((time - t.frenada) / (t.reaccion - t.frenada));
  const settled = smooth((time - t.reaccion - 0.4) / (t.asentamiento - t.reaccion - 0.4));
  const walking = (1 - smooth((time - t.entrada + 0.4) / 0.5));
  const walk = Math.sin(time * 15) * 26 * walking;
  return { x: -140 + 410 * (1 - (1 - entering) ** 3) + Math.sin(stop * Math.PI) * 12,
    hip: Math.abs(Math.sin(time * 15)) * 5 * walking, leg: walk, lean: (1 - stop) * 7 - reaction * (1 - settled) * 6,
    arm: -walk * 0.7 - reaction * (1 - settled * 0.8) * 100 * direction.intensidad,
    brow: reaction * (1 - settled * 0.8), head: reaction * (1 - settled) * 9,
    cameraX: direction.camara.desplazamiento * smooth((time - 0.7) / 4), cameraScale: 1 + (direction.camara.acercamiento - 1) * smooth(time / 5),
    settled, reaction, walking };
}

export function characterSvg(card: VisualCard, direction: CharacterDirection, time: number) {
  const p = characterPose(direction, time);
  const garment = card.paleta[0]; const background = card.paleta[1] ?? "#f5eddf";
  const apron = /delantal|apron/i.test(card.vestuario); const hat = /gorra|sombrero|cap/i.test(card.vestuario);
  const broad = /ancha|robust|amplia/i.test(card.rasgos) ? 1.15 : 1;
  const layer = (depth: number, body: string) => `<g transform="translate(${-p.cameraX * depth} 0) translate(270 480) scale(${1 + (p.cameraScale - 1) * depth}) translate(-270 -480)">${body}</g>`;
  const joint = (x: number, y: number, angle: number, body: string) => `<g transform="translate(${x} ${y}) rotate(${angle})">${body}</g>`;
  const leg = (angle: number) => joint(0, 0, angle, '<path d="M0 0L0 95L9 157" fill="none" stroke="#343250" stroke-width="25" stroke-linecap="round"/><path d="M-3 156h31" stroke="#211d30" stroke-width="17" stroke-linecap="round"/>');
  const arm = (angle: number, right = false) => joint(right ? 53 : -53, -105, angle,
    `<path d="M0 0L${right ? 12 : -12} 57L${right ? 20 : -20} 105" fill="none" stroke="${garment}" stroke-width="22" stroke-linecap="round"/><circle cx="${right ? 20 : -20}" cy="108" r="13" fill="#d8a482"/>`);
  const smile = p.settled > 0.5 || direction.pose === "alivio";
  const head = joint(0, -176, p.head,
    `<rect x="-13" y="35" width="26" height="38" rx="10" fill="#c68e6c"/><ellipse cy="-4" rx="45" ry="54" fill="#e0af8a"/><path d="M-44-9Q-56-72 5-64Q53-61 43-6L29-30Q-2-17-31-33Z" fill="#3b2f40"/>
    ${hat ? `<path d="M-49-39Q-39-91 26-70L48-35Z" fill="${garment}"/>` : ""}
    <path d="M-27 ${-16 - p.brow * 12}l15 -2M12 ${-18 - p.brow * 12}l15 2" stroke="#392d3a" stroke-width="4" stroke-linecap="round"/>
    <ellipse cx="-20" cy="3" rx="9" ry="${8 + p.brow * 5}" fill="white"/><ellipse cx="20" cy="3" rx="9" ry="${8 + p.brow * 5}" fill="white"/>
    <circle cx="${-18 + p.reaction * 3}" cy="3" r="4" fill="#302332"/><circle cx="${22 + p.reaction * 3}" cy="3" r="4" fill="#302332"/>
    ${smile ? '<path d="M-14 28Q0 42 15 26" fill="none" stroke="#8c554c" stroke-width="4"/>' : `<ellipse cy="30" rx="${5 + p.brow * 4}" ry="${3 + p.brow * 10}" fill="#885044"/>`}`);
  const body = `<g data-layer="character" transform="translate(${p.x} ${675 - p.hip}) scale(${broad} 1)">
    <ellipse cx="0" cy="174" rx="68" ry="12" fill="#252033" opacity=".15"/>
    ${joint(-25, 0, 0, leg(p.leg))}${joint(25, 0, 0, leg(-p.leg))}
    <g transform="rotate(${p.lean})">${arm(-p.leg * 0.5)}<path d="M-47-128Q0-146 47-128L58 0Q0 22-58 0Z" fill="${garment}"/>
      ${apron ? '<path d="M-29-126H29L43 1H-43Z" fill="#ffffff" opacity=".6"/><path d="M-28-125L-21-71M28-125L21-71" stroke="#fff" stroke-width="6"/>' : ""}
      ${head}${arm(p.arm, true)}</g></g>`;
  const room = `<rect width="540" height="960" fill="${background}"/><path d="M0 705H540V960H0Z" fill="#d8cab8"/><path d="M0 705H540" stroke="#b8a997" stroke-width="4"/><rect x="26" y="190" width="135" height="510" rx="12" fill="#a59bb9" opacity=".4"/><rect x="39" y="207" width="109" height="478" rx="9" fill="#ede5d9"/><circle cx="127" cy="455" r="5" fill="#7a6984"/>`;
  const mid = '<path d="M385 250H510M395 440H510" stroke="#b4a48f" stroke-width="12"/><rect x="418" y="185" width="49" height="60" rx="6" fill="#baaccc"/>';
  const foreground = '<path d="M421 901L411 784H501L489 901Z" fill="#85728f"/><path d="M452 789Q384 711 426 690Q460 711 452 789M454 789Q512 692 515 746Q503 780 454 789" fill="#6c947c"/>';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="540" height="960" viewBox="0 0 540 960">${layer(.2, room)}${layer(.5, mid)}${layer(1, body)}${layer(1.4, foreground)}</svg>`;
}
