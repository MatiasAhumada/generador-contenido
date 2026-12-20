"use client";
import { useCallback,useEffect,useState } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { readApi,mutateApi,apiMessage,localMedia } from "./api";
const schema=z.object({state:z.enum(["none","rendering","ready","failed","expired"]),progress:z.number(),message:z.string(),url:localMedia.nullable(),download:localMedia.nullable(),cost:z.literal(0)});
export function RehearsalExport({project}:{project:string}){
 const [data,setData]=useState<z.output<typeof schema>|null>(null);const [error,setError]=useState("");const [busy,setBusy]=useState(false);const endpoint=`/api/proyectos/${encodeURIComponent(project)}/ensayo/exportacion`;
 const refresh=useCallback(async()=>{try{setData(await readApi(endpoint,schema));setError("");}catch(e){setError(apiMessage(e));}},[endpoint]);
 useEffect(() => {
   const controller = new AbortController();
   const { signal } = controller;
   readApi(endpoint, schema, signal).then(result => {
     if (signal.aborted) return;
     setData(result);
     setError("");
   }).catch(cause => {
     if (!signal.aborted) setError(apiMessage(cause));
   });
   return () => controller.abort();
 }, [endpoint]);
 useEffect(()=>{if(data?.state!=="rendering")return;const timer=setInterval(()=>void refresh(),2500);return()=>clearInterval(timer);},[data?.state,refresh]);
 async function exportVideo(){if(busy||data?.state==="rendering")return;setBusy(true);setError("");try{setData(await mutateApi("POST",endpoint,schema,{}));}catch(e){setError(apiMessage(e));}finally{setBusy(false);}}
 return <section aria-label="Exportación MP4 del ensayo" className="mt-3 flex flex-col gap-3 rounded-xl border p-4"><h4 className="font-semibold">MP4 del montaje de 30 segundos</h4>
  <p className="text-xs">Mismos 14 planos, George y subtítulos. Exportación local con materiales guardados · USD 0 adicional.</p>
  {data?.state==="ready"&&data.url?<><p role="status">{data.message}</p><video aria-label="MP4 exportado del ensayo de 30 segundos" src={data.url} controls playsInline preload="metadata" className="mx-auto max-h-[70vh] max-w-full rounded-xl" onPlay={e=>{for(const media of document.querySelectorAll<HTMLMediaElement>("audio, video"))if(media!==e.currentTarget)media.pause();}}/><Button asChild><a href={data.download!}>Descargar MP4 del ensayo</a></Button></>:<><Button disabled={busy||data?.state==="rendering"} onClick={()=>void exportVideo()}>{data?.state==="rendering"?"Exportando ensayo…":data?.state==="expired"?"Recuperar MP4 del ensayo · sin costo":"Exportar ensayo a MP4 · sin costo"}</Button>{data&&<p role="status" className="text-xs">{data.message}</p>}{data?.state==="rendering"&&<progress aria-label="Progreso de exportación del ensayo" value={data.progress} max="100" className="w-full"/>}</>}
  {error&&<Alert>{error}<Button variant="outline" onClick={()=>void refresh()}>Actualizar estado · sin generar</Button></Alert>}
 </section>;
}
