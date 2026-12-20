import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { readFile,writeFile,mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { z } from "zod";
import { getPrisma } from "@/lib/prisma";
import { asJsonObject } from "@/server/domain/json";
import { findProject } from "@/server/repository/project.repository";
import { writeStudio } from "@/server/repository/studio.repository";
import { projectArtifact } from "@/server/pipeline/context";
import { sourceAudio } from "@/server/pipeline/visual-plan";
import { openExport } from "@/server/storage/exports";
import { notFound } from "@/server/http/route";
import { viewShortRehearsal } from "./short-rehearsal.service";

export const rehearsalExportState=z.object({signature:z.string(),token:z.string(),state:z.enum(["rendering","ready","failed"]),started:z.number(),progress:z.number(),id:z.string().optional(),message:z.string()});
export async function rehearsalExportInput(studio:string,pid:string){
 const project=await findProject(studio,pid)??notFound();const plan=await viewShortRehearsal(studio,pid);const audio=await sourceAudio(project);const artifact=await projectArtifact({project},audio.pista);
 const source=await readFile(resolve("src/components/studio/short-rehearsal-scene.tsx"));const captions=await readFile(resolve("src/lib/short-rehearsal.ts"));
 const signature=createHash("sha256").update(JSON.stringify({renderer:1,source:source.toString(),captions:captions.toString(),plan,audio:artifact.checksum,width:720,height:1280,fps:25})).digest("hex");
 return {project,plan,audio,signature};
}
export async function viewRehearsalExport(studio:string,pid:string){
 const input=await rehearsalExportInput(studio,pid);const state=rehearsalExportState.safeParse(asJsonObject(input.project.config).short_rehearsal_export).data;
 const base={state:"none",progress:0,message:"Exportá los 14 planos con George y subtítulos. Sin generar contenido ni cobrar.",url:null as string|null,download:null as string|null,cost:0};
 if(!state||state.signature!==input.signature)return base;
 if(state.state==="ready"&&state.id){const row=await getPrisma().export.findFirst({where:{id:state.id,projectId:input.project.id,purgedAt:null}});const file=row?await openExport(state.id):null;if(file){await file.close();if(row!.expiresAt.getTime()>Date.now()){const url=`/api/proyectos/${encodeURIComponent(pid)}/exportacion/${state.id}`;return {...base,...state,url,download:`${url}?descargar=true`};}}return {...base,state:"expired",message:"La descarga venció. Recuperar o volver a montar no genera contenido ni cobra."};}
 if(state.state==="rendering"&&Date.now()-state.started>30*60_000)return {...base,state:"failed",message:"El montaje anterior se interrumpió. Podés reintentarlo sin generar contenido ni cobrar."};
 return {...base,...state};
}
/** One explicit local render per signature; no production pipeline or provider is invoked. */
export async function startRehearsalExport(studio:string,pid:string){
 const input=await rehearsalExportInput(studio,pid);let launch=false;const token=randomUUID();
 await writeStudio(studio,async db=>{
  const project=await findProject(studio,pid,db)??notFound();const config=asJsonObject(project.config);const prior=rehearsalExportState.safeParse(config.short_rehearsal_export).data;
  if(prior?.signature===input.signature){
   if(prior.state==="rendering"&&Date.now()-prior.started<30*60_000)return;
   if(prior.state==="ready"&&prior.id){const row=await db.export.findFirst({where:{id:prior.id,projectId:project.id,purgedAt:null}});const file=row?await openExport(prior.id):null;if(file){await file.close();await db.export.update({where:{id:prior.id},data:{expiresAt:new Date(Date.now()+3600_000)}});return;}}
  }
  const state={signature:input.signature,token,state:"rendering",started:Date.now(),progress:0,message:"Preparando exportación local de 30 segundos…"};
  await db.project.update({where:{id:project.id},data:{config:{...config,short_rehearsal_export:state}}});launch=true;
 });
 if(launch){
  const child=spawn(process.execPath,["--import","tsx",resolve("src/server/cli/render-short-rehearsal.ts"),studio,pid,token],{cwd:process.cwd(),windowsHide:true,stdio:["ignore","ignore","pipe"],env:process.env});
  let diagnostic="";child.stderr.on("data",chunk=>{diagnostic=(diagnostic+String(chunk)).slice(-8000);});
  child.on("error",()=>{void failRehearsalExport(studio,pid,token);});
  child.on("exit",code=>{if(code!==0){void failRehearsalExport(studio,pid,token);void mkdir(resolve(".local/rehearsal-export"),{recursive:true}).then(()=>writeFile(resolve(`.local/rehearsal-export/${token}.log`),diagnostic)).catch(()=>{});}});
 }
 return viewRehearsalExport(studio,pid);
}
export async function failRehearsalExport(studio:string,pid:string,token:string){
 await writeStudio(studio,async db=>{const p=await findProject(studio,pid,db);if(!p)return;const c=asJsonObject(p.config);const state=rehearsalExportState.safeParse(c.short_rehearsal_export).data;if(state?.token===token&&state.state==="rendering")await db.project.update({where:{id:p.id},data:{config:{...c,short_rehearsal_export:{...state,state:"failed",message:"No se pudo completar la exportación local. Podés reintentar sin generar ni cobrar."}}}});}).catch(()=>{});
}
