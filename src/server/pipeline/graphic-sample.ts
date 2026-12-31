import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { checkedSeries, graphicPlan, type GraphicPlan } from "@/server/domain/graphic-plan";

type Style = GraphicPlan["style"];

const resources = {
  vectorial: "SVGSVGElement",
  tecnico: "SVGRectElement",
  minimal: "CanvasRenderingContext2D",
} as const;

export function verifyGraphicRuntime(style: Style, source: string) {
  if (!source.includes("@license") || !source.includes("https://gsap.com/standard-license") ||
    createHash("sha256").update(source).digest("hex") !== "3d1bea374ab1b703cc5c4105358eec63c4465efdc573931dc116e34a0a190c1b") {
    throw new Error(style + ": GSAP o licencia sin verificar");
  }
}

function vectorial(plan: Extract<GraphicPlan, { style: "vectorial" }>) {
  return plan.marks.map((_, i) => {
    const scale = plan.scale ** (i / (plan.marks.length - 1));
    return `<g transform="translate(270 480) scale(${scale})">
      <circle r="140" fill="none" stroke="#51627e" stroke-dasharray="4 8"/>
      <circle r="84" fill="#ffad62"/>
      <path class="orbit" d="M140 0 A140 140 0 1 1 -140 0 A140 140 0 1 1 140 0" fill="none" stroke="#73edd6" stroke-width="4" pathLength="1" stroke-dasharray="1"/>
      <circle class="moon" cx="140" r="15" fill="#73edd6"/>
    </g>`;
  });
}

function tecnico(plan: Extract<GraphicPlan, { style: "tecnico" }>) {
  const values = checkedSeries(plan.series, plan.marks.length);
  const max = Math.max(...values);
  return values.map((value, i) => `
    <path d="M86 280V664H488 M86 472H488 M86 280H488" stroke="#71819a" fill="none"/>
    ${[0, max / 2, max].map((tick, j) =>
      `<text x="48" y="${672 - j * 192}">${tick}</text>`).join("")}
    ${values.slice(0, i + 1).map((n, j) => {
      const h = 384 * n / max;
      const x = 123 + 65 * j;
      return `<rect x="${x - 22}" width="44" y="${664 - h}" height="${h}" fill="${i === j ? "#ffad62" : "#73edd6"}"/>
        <text x="${x}" y="${646 - h}">${n}</text><text x="${x}" y="702">${j + 1}</text>`;
    }).join("")}
    <text x="270" y="200">${plan.series === "dobles" ? "2 elevado a " + i : (i + 1) + " al cuadrado"} = ${value}</text>`);
}

const minimal = `
function draw(i,p) {
  const c=document.querySelector("canvas").getContext("2d");
  c.clearRect(0,0,540,960);
  c.strokeStyle="#73edd6";
  c.lineWidth=5;
  c.lineCap="round";
  function line(x,y,a,b){
    c.beginPath(); c.moveTo(x,y); c.lineTo(a,b); c.stroke();
  }
  function branch(x,y,angle,depth,len){
    const size=len*(depth===i?p:1);
    const a=x+Math.sin(angle)*size,b=y-Math.cos(angle)*size;
    line(x,y,a,b);
    if(depth<i) for(const sign of [-1,1]) branch(a,b,angle+sign*.48,depth+1,len*.72);
  }
  if(plan.variant==="arbol") branch(270,695,0,0,140);
  else for(let j=0;j<=i;j++){
    const x=54+j*72,y=700-j*72,progress=j===i?p:1;
    line(x,y,x,y-72*Math.min(1,progress*2));
    if(progress>.5) line(x,y-72,x+72*(progress*2-1),y-72);
  }
}`;

function script(code: string) {
  return "data:text/javascript;base64," + Buffer.from(code).toString("base64");
}

export async function graphicSample(input: unknown) {
  const plan = graphicPlan.parse(input);
  const source = await readFile(join(process.cwd(), "node_modules/gsap/dist/gsap.min.js"), "utf8");
  verifyGraphicRuntime(plan.style, source);
  const scenes = plan.style === "minimal" ? '<canvas width="540" height="960"></canvas>' :
    `<svg width="540" height="960">${(plan.style === "vectorial" ? vectorial(plan) : tecnico(plan))
      .map(scene => '<g class="shot">' + scene + '</g>').join("")}</svg>`;
  const runtime = `
    const plan=${JSON.stringify(plan)};
    if(!window.${resources[plan.style]} || !window.gsap) throw Error(plan.style);
    ${plan.style === "minimal" ? minimal : ""}
    const clock={second:0};
    const timeline=gsap.timeline({paused:true}).to(clock,{second:plan.duration,duration:plan.duration,ease:"none"});
    function paint(){
      const t=clock.second;
      const i=plan.marks.findLastIndex(m=>m.second<=t);
      const p=Math.min(1,(t-plan.marks[i].second)/1.5);
      document.querySelector("footer").textContent=plan.marks[i].label;
      document.querySelector("header").textContent=plan.style.toUpperCase()+"   /   0"+(i+1);
      if(plan.style==="minimal") return draw(i,.2+.8*p);
      document.querySelectorAll(".shot").forEach((s,j)=>{
        s.style.display=j===i?"":"none";
        if(i!==j)return;
        if(plan.style==="vectorial"){
          s.querySelector(".orbit").setAttribute("stroke-dashoffset",1-p);
          s.querySelector(".moon").setAttribute("transform","rotate("+360*p+")");
        }else s.querySelectorAll("rect")[i].setAttribute("opacity",.55+.45*p);
      });
    }
    window.seek=t=>{timeline.pause(t);paint()};
    paint();
    timeline.eventCallback("onUpdate",paint).play();
  `;
  return `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src data:; style-src 'unsafe-inline'; base-uri 'none'">
    <style>body{margin:0;background:#101829;color:white;font: bold 30px Arial;text-align:center;width:540px}
    header,footer{position:absolute;width:540px;top:820px}header{top:90px;color:#73edd6;font-size:24px;letter-spacing:4px}
    text{font: bold 26px Arial;text-anchor:middle;fill:white}</style>
    <header></header>${scenes}<footer></footer>
    <script src="${script(source)}"></script><script src="${script(runtime)}"></script>`;
}
