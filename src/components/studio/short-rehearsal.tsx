"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { z } from "zod";
import { readApi, apiMessage, localMedia } from "./api";
import { Alert } from "@/components/ui/feedback";
import { Button } from "@/components/ui/button";
import { RehearsalScene } from "./short-rehearsal-scene";
import { rehearsalCaption } from "@/lib/short-rehearsal";
import { RehearsalExport } from "./rehearsal-export";

const shot=z.object({id:z.string(),start:z.number(),end:z.number(),action:z.string(),reaction:z.string(),motion:z.string(),view:z.string()});
const schema=z.object({source:z.string(),voice:z.string(),audio:localMedia,duration:z.literal(30),marks:z.array(z.object({w:z.string(),s:z.number(),e:z.number()})),shots:z.array(shot),assets:z.array(z.object({id:z.string(),url:localMedia,checksum:z.string()})),cost:z.object({additional:z.number(),committedOriginal:z.number(),limit:z.number(),futureIllustrative:z.number()}),notice:z.string()});
export type RehearsalData=z.output<typeof schema>;
export function ShortRehearsal({project}:{project:string}) {
 const [data,setData]=useState<RehearsalData|null>(null);const [error,setError]=useState("");const [time,setTime]=useState(0);const [playing,setPlaying]=useState(false);const [ready,setReady]=useState(false);const [layersReady,setLayersReady]=useState(false);const [audioReady,setAudioReady]=useState(false);
 const audio=useRef<HTMLAudioElement>(null);const video=useRef<HTMLVideoElement>(null);const clock=useRef(0);
 const [attempt,setAttempt]=useState(0);
 useEffect(()=>{let live=true;void readApi(`/api/proyectos/${encodeURIComponent(project)}/ensayo`,schema).then(value=>{if(live)setData(value);}).catch(e=>{if(live)setError(apiMessage(e));});return()=>{live=false;};},[project,attempt]);
 useEffect(()=>{if(!data)return;let live=true;void Promise.all(data.assets.filter(a=>a.id!=="gag-clip").map(a=>new Promise<void>((resolve,reject)=>{const img=new Image();img.onload=()=>resolve();img.onerror=()=>reject(new Error("No se pudo cargar una capa guardada del ensayo."));img.src=a.url;}))).then(()=>{if(live)setLayersReady(true);}).catch(e=>{if(live)setError(apiMessage(e));});return()=>{live=false;};},[data]);
 const current=data?.shots.find(s=>time>=s.start&&time<s.end)??data?.shots.at(-1);
 const openingEnd=data?.shots[0]?.end??0;
 useEffect(()=>{if(!playing)return;function tick(){const t=audio.current?.currentTime??0;setTime(t);if(video.current&&t<openingEnd&&Math.abs(video.current.currentTime-t)>.15)video.current.currentTime=t;clock.current=requestAnimationFrame(tick);}clock.current=requestAnimationFrame(tick);return()=>cancelAnimationFrame(clock.current);},[playing,openingEnd]);
 useEffect(()=>{const v=video.current;if(!v)return;if(playing&&current?.id===data?.shots[0]?.id){v.currentTime=audio.current?.currentTime??0;void v.play().catch(()=>{audio.current?.pause();setError("No se pudo reproducir el clip guardado. Volvé a pulsar Reproducir.");});}else v.pause();},[playing,current?.id,data]);
 async function toggle(){if(!audio.current)return;if(playing){audio.current.pause();return;}try{if(audio.current.currentTime>=29.99){audio.current.currentTime=0;setTime(0);}await audio.current.play();}catch{setError("No se pudo abrir la voz guardada.");}}
 function seek(t:number){if(audio.current){audio.current.currentTime=t;if(video.current&&t<openingEnd)video.current.currentTime=t;setTime(t);}}
 if(!data)return <section aria-label="Ensayo de 30 segundos">{error?<><Alert>{error}</Alert><Button variant="outline" onClick={()=>{setError("");setAttempt(n=>n+1);}}>Reintentar carga del ensayo · sin generar</Button></>:<p role="status">Cargando el ensayo guardado…</p>}</section>;
 const assets=Object.fromEntries(data.assets.map(a=>[a.id,a.url]));const first=current?.id===data.shots[0]?.id;
 const captions=rehearsalCaption(data.marks,time);
 return <section aria-label="Ensayo reversible de 30 segundos" className="flex min-w-0 flex-col gap-3 rounded-2xl border p-4">
  <h3 className="font-semibold">El QR del kiosco · ensayo por voz</h3><p className="text-xs text-muted-foreground">14 planos · 30 s · {data.voice} · capas de la misma base aprobada</p>
  <div className="relative mx-auto aspect-[9/16] w-full max-w-[360px] overflow-hidden rounded-xl bg-black" aria-label={`Plano ${current?.id}: ${current?.action}`}>
   <video ref={video} src={assets["gag-clip"]} muted playsInline preload="auto" className={`absolute inset-0 h-full w-full object-cover ${first?"":"invisible"}`} onLoadedMetadata={e=>{if(e.currentTarget.duration<openingEnd)setError("El clip guardado no cubre la apertura; no se estira ni se congela.");else setReady(true);}} onError={()=>setError("Falta el clip guardado de la papa.")} />
   {!first&&current&&<RehearsalScene assets={assets} view={current.view} elapsed={Math.max(0,time-current.start)} duration={current.end-current.start} />}
   {captions.length>0&&<p className="absolute bottom-[7%] left-[7%] right-[7%] text-center text-lg font-semibold leading-tight text-white [text-shadow:0_2px_3px_black,1px_0_2px_black,-1px_0_2px_black]" aria-live="off">{captions.map(m=>m.w).join(" ")}</p>}
  </div>
  <audio ref={audio} src={data.audio} preload="auto" onCanPlay={()=>setAudioReady(true)} onLoadedMetadata={e=>{if(Math.abs(e.currentTarget.duration-30)>.05)setError("El archivo de voz no dura 30 segundos; no se rellena la prueba.");}} onPlay={()=>setPlaying(true)} onPause={()=>setPlaying(false)} onEnded={()=>{setPlaying(false);setTime(30);}} onSeeked={()=>setTime(audio.current?.currentTime??0)} onError={()=>setError("No se pudo cargar el audio original de George.")} />
  <div className="flex items-center gap-3"><Button disabled={!ready||!layersReady||!audioReady||Boolean(error)} onClick={()=>void toggle()}>{playing?"Pausar":"Reproducir ensayo"}</Button><Button variant="outline" onClick={()=>seek(0)}>Volver al inicio</Button></div>
  <input aria-label="Posición del ensayo" type="range" min="0" max="30" step="0.01" value={time} onChange={e=>seek(Number(e.target.value))} />
  <p className="text-xs">{current?.action}</p><p className="text-xs text-muted-foreground">{current?.reaction}</p>
  <p className="text-xs">Costo adicional de esta prueba: USD {data.cost.additional.toFixed(2)}. Materiales originales: USD {data.cost.committedOriginal.toFixed(5)} acumulados. Tope general: USD {data.cost.limit.toFixed(2)}.</p>
  <p className="text-xs text-muted-foreground">La alternativa futura de un clip + tres bases + voz ronda USD {data.cost.futureIllustrative.toFixed(2)} con los valores de referencia. Requiere cotización antes de generar.</p>
  <Link className="text-xs underline" href={`/shorts?proyecto=${encodeURIComponent(data.source)}`}>Abrir el original conservado</Link>
  <details><summary className="text-sm">Revisar cortes y acciones</summary><ol className="mt-2 space-y-2">{data.shots.map(s=><li key={s.id}><button className="text-left text-xs underline" onClick={()=>seek(s.start)}>{s.id} · {s.start.toFixed(3)}–{s.end.toFixed(3)} s · {s.action}</button><p className="text-xs text-muted-foreground">{s.motion}</p></li>)}</ol></details>
  <p className="text-xs text-muted-foreground">{data.notice}</p>{error&&<Alert>{error}</Alert>}<RehearsalExport project={project}/>
 </section>;
}
