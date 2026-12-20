"use client";
import Image from "next/image";
import { EditorialSceneFrames } from "./editorial-scene-frames";
import { useEffect, useState, useRef } from "react";
import { z } from "zod";
import { JobMonitor } from "./job-monitor";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { apiMessage, mutateApi, localMedia, queuedSchema, readApi } from "./api";
const result=z.object({trabajo_id:z.string().optional(),revision:z.string().optional(),proposal:z.object({token:z.string(),amount:z.string(),committed:z.string(),remaining:z.string(),expires:z.number()}).nullable().optional(),frame:z.object({id:z.string(),estado:z.string(),url:localMedia.nullable(),estimado:z.string(),real:z.string().nullable(),simulado:z.boolean(),diagnostico:z.string().optional(),etapa:z.string().optional()}).nullable()});
export function EditorialFrame({project,busy,refresh}:{project:string;busy:boolean;refresh:()=>void}) {
 const [data,setData]=useState<z.output<typeof result>>({frame:null}); const [error,setError]=useState(""); const [loading,setLoading]=useState(false);
 const lock=useRef(false); const [job,setJob]=useState<string|null>(null);
 const endpoint=`/api/proyectos/${encodeURIComponent(project)}/editorial`;
 useEffect(()=>{let active=true;void readApi(endpoint,result).then(value=>{if(active)setData(value);}).catch(e=>{if(active)setError(apiMessage(e));});return()=>{active=false;};},[endpoint]);
 async function act(accion:"generar"|"aprobar"|"animar"|"recuperar"|"confirmar") {if(lock.current)return;lock.current=true;setLoading(true);setError("");try{const value=await mutateApi("POST",endpoint,result,{accion,id:accion==="confirmar"?data.proposal?.token:data.frame?.id});setData(value);if(value.trabajo_id){setJob(value.trabajo_id);refresh();}}catch(e){setError(apiMessage(e));}finally{lock.current=false;setLoading(false);}}
 async function script(voice=false) {if(lock.current)return;lock.current=true;setLoading(true);setError("");try{const queued=await mutateApi("POST",`/api/proyectos/${encodeURIComponent(project)}/generar`,queuedSchema,voice?{tanda:"voz",modo:"pendientes"}:{pasos:["guion"],modo:"todo"},crypto.randomUUID());setJob(queued.trabajo_id);refresh();}catch(e){setError(apiMessage(e));}finally{lock.current=false;setLoading(false);}}
 const [framesReady,setFramesReady]=useState(false);
 const f=data.frame;
 return <section aria-label="Fotograma editorial" className="rounded-2xl border p-4"><h3 className="font-semibold">Dirección y bases por plano</h3><p className="text-xs text-muted-foreground">El límite vigente y el saldo se muestran en la cotización completa. Se conservan materiales y voz.</p>{f?.url&&<details><summary>Imagen histórica · no se usa como base común</summary><Image unoptimized width={720} height={1280} alt="Material histórico" src={f.url} className="h-auto w-auto max-h-40 rounded-lg"/></details>}<EditorialSceneFrames project={project} busy={busy||loading||Boolean(job)} ready={setFramesReady}/><Button disabled={busy||loading||Boolean(job)||!framesReady} onClick={()=>void act("animar")}>Animar planos aprobados y montar</Button><Button variant="outline" disabled={busy||loading||Boolean(job)} onClick={()=>void script(true)}>Generar / reanudar solo Voz</Button><Button variant="outline" disabled={busy||loading||Boolean(job)} onClick={()=>void script()}>Regenerar solo guion</Button>{job&&<JobMonitor id={job} onTerminal={()=>{setJob(null);refresh();}}/>}{data.revision&&<p className="mt-2 text-xs text-muted-foreground">Revisión {data.revision}</p>}{error&&<Alert>{error}</Alert>}</section>;
}
