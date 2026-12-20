"use client";
import { useId } from "react";

/** One continuous set with articulated saved character pieces. Audio time drives every pose. */
export function RehearsalScene({assets,view,elapsed,duration}:{assets:Record<string,string>;view:string;elapsed:number;duration:number}) {
 const uid=useId().replace(/:/g,"");const p=Math.min(1,elapsed/Math.max(.1,duration));const ease=1-Math.pow(1-p,3);const beat=Math.sin(elapsed*7);const nod=Math.sin(elapsed*4)*2;
 const close=view==="client"?"300 270 420 747":view==="merchant"?"0 330 420 747":"0 0 720 1280";
 const phoneView=view==="phone";const detail=["scan","bag","correct","payment"].includes(view);
 const clientTilt=view==="client"?-5*ease+nod:view==="laugh"?beat*2:nod;
 const merchantTilt=view==="merchant"?Math.sin(elapsed*5)*4:view==="laugh"?-beat*2:nod;
 const clientReach=view==="delivery"? -32*ease:view==="laugh"?45*ease:detail?-25*ease:beat*3;
 const merchantReach=["delivery","correct"].includes(view)?40*ease:view==="two"?-35*ease:beat*3;
 const img=(id:string)=> <image href={assets[id]} width="720" height="1280" />;
 function qr(x:number,y:number,label:string){return <g transform={`translate(${x} ${y})`}><rect width="144" height="182" rx="4" fill="#eee2c6" stroke="#302b23" strokeWidth="4"/><g transform="translate(14 14)">{Array.from({length:11},(_,r)=>Array.from({length:11},(_,c)=>(r<3&&c<3||r<3&&c>7||r>7&&c<3||(r*7+c*3+r*c)%5<2)?<rect key={`${r}-${c}`} x={c*10} y={r*10} width="10" height="10" fill="#252323"/>:null))}</g><text x="72" y="159" textAnchor="middle" fontSize="17" fontWeight="bold" fill="#252323">{label}</text></g>;}
 function phoneContent(approved=false){return <g>{img("phone")}<polygon points="73,388 312,384 406,956 169,1027" fill="#e9dfc5"/><g transform={`translate(${beat*6} ${Math.cos(elapsed*7)*5}) rotate(${beat*5} 276 680)`}><g clipPath={`url(#${uid}potato)`}>{img("phone")}</g>{[[261,580],[288,594],[244,633],[301,680],[266,716],[295,742]].map(([x,y],i)=><ellipse key={i} cx={x} cy={y} rx="3" ry="5" fill="#947447"/>)}<path d={`M239 625 Q${202-beat*15} 590 213 ${517+beat*24} M315 622 Q${350+beat*15} 585 337 ${509-beat*24} M254 765 L${239+beat*16} 824 L${213+beat*16} 833 M298 765 L${319+beat*16} 818 L${345+beat*16} 816`} fill="none" stroke="#30291f" strokeWidth="6" strokeLinecap="round"/><circle cx="264" cy="626" r="3" fill="#30291f"/><circle cx="291" cy="624" r="3" fill="#30291f"/><path d="M270 642 Q280 653 291 640" fill="none" stroke="#30291f" strokeWidth="3"/></g>{approved&&<g><polygon points="73,388 312,384 406,956 169,1027" fill="#e8e0c8"/><path d="M180 650 L247 720 L337 566" fill="none" stroke="#28725e" strokeWidth="17" strokeLinecap="round"/><text x="257" y="793" textAnchor="middle" fontSize="29" fontWeight="bold" transform="rotate(-9 257 793)" fill="#292820">PAGO APROBADO</text></g>}</g>;}
 return <svg viewBox={phoneView||detail?"0 0 720 1280":close} className="absolute inset-0 h-full w-full" role="img" aria-label="Actuación con capas de los personajes guardados">
  <defs><clipPath id={`${uid}potato`}><ellipse cx="278" cy="655" rx="53" ry="116"/></clipPath></defs>
  <image href={assets.wall} width="720" height="1280"/><image href={assets.counter} x="0" y="920" width="720" height="360" preserveAspectRatio="none"/>
  {phoneView?<><g transform={`translate(${8*ease} ${-12*ease})`}>{phoneContent()}</g><g transform={`translate(${20*ease} ${55*ease})`}>{img("bag")}</g></>:detail?<>
    <g transform={`translate(${view==="bag"?-45*ease:20} ${view==="bag"?-80*ease:35}) rotate(${view==="bag"?Math.sin(p*Math.PI)*9:0} 580 850)`}>{img("bag")}</g>
    {view==="scan"&&<g transform={`translate(${230-80*ease} ${90-50*ease}) scale(.8)`}>{phoneContent()}<path d={`M80 ${470+ease*330} L350 ${440+ease*330}`} stroke="#358369" strokeWidth="5"/></g>}
    {view==="bag"&&<g transform={`translate(${-30+50*ease} ${-60*ease})`}>{qr(460,745,"PAPAS")}</g>}
    {view==="correct"&&<><g transform={`translate(${-220+220*ease} ${-20*ease})`}>{qr(310,655,"KIOSCO")}</g><g transform={`translate(${250-55*ease} 270) scale(.55)`}>{phoneContent()}</g></>}
    {view==="payment"&&<><g transform="translate(180 120) scale(.83)">{phoneContent(p>.1)}</g>{qr(490,760,"KIOSCO")}<g transform={`translate(${80*ease} 1100)`}><path d="M0 20 L35 55 L95 -20" stroke="#28725e" strokeWidth="10" fill="none"/><text x="115" y="35" fontSize="28" fontWeight="bold" fill="#252323">RECIBIDO</text></g></>}
   </>:<>
    {img("merchant-body")}{img("client-body")}
    <g transform={`rotate(${merchantTilt} 95 690)`}>{img("merchant-head")}</g>
    <g transform={`rotate(${clientTilt} 566 625)`}>{img("client-head")}</g>
    <g transform={`translate(${merchantReach} ${view==="merchant"?-15*ease:Math.sin(elapsed*3)*4}) rotate(${-nod} 95 920)`}>{img("merchant-arm")}</g>
    <g transform={`translate(${clientReach} ${view==="laugh"?40*ease:-Math.sin(elapsed*3)*5}) rotate(${nod} 550 875)`}>{img("client-arm")}</g>
    <g transform={`translate(${view==="two"?-45*ease:view==="delivery"?65*ease:0} ${view==="laugh"?-30*ease:0})`}>{img("alfajor")}</g>
    {view==="merchant"&&<g transform={`translate(${-40+15*ease} ${650-40*ease}) scale(.25)`}>{phoneContent(true)}<polygon points="73,388 312,384 406,956 169,1027" fill="#e9dfc5"/><text x="245" y="670" fontSize="50" fontWeight="bold" textAnchor="middle" fill="#292820">SIN COBRO</text></g>}
    {(view==="client"||view==="laugh")&&<g transform={`translate(${400+20*ease} ${660+(view==="laugh"?120*ease:0)}) scale(.22)`}>{phoneContent()}</g>}
   </>}
 </svg>;
}
