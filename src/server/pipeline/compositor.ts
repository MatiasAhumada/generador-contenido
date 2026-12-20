import { STUDIO_NAME } from "@/constants/brand.constant";
import type { Composition, graphicsOptions } from "@/server/domain/visual";

const replacements: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const escapeMarkup = (value: string) => value.replace(/[&<>"']/gu, (character) => replacements[character]);
type Graphics = ReturnType<typeof graphicsOptions.parse>;

export function sceneHtml(scene: Composition, graphics: Graphics, image?: Buffer) {
  const p = graphics.paleta;
  let background = "";
  if (image) background = `<img class="scene" src="data:image/webp;base64,${image.toString("base64")}" />`;
  const title = scene.cartela ? `<main><div class="rule"></div><h1>${escapeMarkup(scene.cartela.titulo)}</h1><p>${escapeMarkup(scene.cartela.subtitulo)}</p></main>` : "";
  const label = scene.rotulo ? `<aside>${escapeMarkup(scene.rotulo)}</aside>` : "";
  return `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
<style>
html,body{margin:0;width:100%;height:100%;overflow:hidden;background:${p.fondo};color:${p.texto};font-family:Verdana,Arial,sans-serif}
.scene{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}main{position:absolute;top:29%;left:12%;right:12%;overflow-wrap:anywhere}
h1{font-size:8vmin;line-height:1.12;margin:4vmin 0 2vmin}p{font-size:4vmin;line-height:1.35;margin:0}
.rule{background:${p.acento};height:1vmin;width:17vmin}aside{position:absolute;top:8%;left:8%;max-width:78%;overflow-wrap:anywhere;background:rgba(0,0,0,.74);border-left:.8vmin solid ${p.acento};padding:1.5vmin 2.6vmin;font-weight:700;font-size:3.2vmin}
</style>${background}${title}${label}`;
}

export function closingHtml(logo: Buffer) {
  return `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
<style>body{background:#19132a;margin:0;text-align:center;color:#f9f9ff;font:bold 7vmin Verdana,Arial,sans-serif}img{position:absolute;left:50%;top:44%;transform:translate(-50%,-50%);width:25vmin;height:25vmin;object-fit:contain}p{position:absolute;top:62%;width:100%;margin:0;transform:translateY(-50%)}</style>
<img alt="" src="data:image/png;base64,${logo.toString("base64")}"/><p>${STUDIO_NAME}</p>`;
}

export function layerSvg(scene: Composition, graphics: Graphics, card: boolean) {
  const { fondo, texto, acento } = graphics.paleta;
  const body = card && scene.cartela
    ? `<rect width="100%" height="100%" fill="${fondo}"/><path d="M96 179h120" stroke="${acento}" stroke-width="6"/><text x="96" y="266" font-size="49">${escapeMarkup(scene.cartela.titulo)}</text><text x="96" y="330" font-size="26">${escapeMarkup(scene.cartela.subtitulo)}</text>`
    : `<text x="96" y="88" font-size="30">${escapeMarkup(scene.rotulo)}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 540" font-family="Verdana, Arial, sans-serif" fill="${texto}">${body}</svg>`;
}
