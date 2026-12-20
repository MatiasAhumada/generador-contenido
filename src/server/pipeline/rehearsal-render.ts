import { spawn, execFile } from "node:child_process";
import { once } from "node:events";
import { promisify } from "node:util";
import { createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { join, dirname } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import sharp from "sharp";
import { asJsonObject } from "@/server/domain/json";
import { projectBlob,type StageContext } from "./context";
import { ffmpeg, mediaEnvironment } from "./media-process";
import { makeRenderDirectory,dropRenderDirectory,stashExport,removeExport } from "@/server/storage/exports";
import { registerExport } from "@/server/repository/export.repository";
import { findProject } from "@/server/repository/project.repository";
import { writeStudio } from "@/server/repository/studio.repository";
import { rehearsalExportInput,rehearsalExportState } from "@/server/services/rehearsal-export.service";
import { RehearsalScene } from "@/components/studio/short-rehearsal-scene";
import { rehearsalCaption,type SpeechMark } from "@/lib/short-rehearsal";

const FPS=25;const WIDTH=720;const HEIGHT=1280;
export function rehearsalFrameRanges(shots:{start:number;end:number}[],fps=FPS){return shots.map(s=>({start:Math.round(s.start*fps),end:Math.round(s.end*fps)}));}
function assTime(t:number){const c=Math.round(t*100);return `${Math.floor(c/360000)}:${String(Math.floor(c/6000)%60).padStart(2,"0")}:${String(Math.floor(c/100)%60).padStart(2,"0")}.${String(c%100).padStart(2,"0")}`;}
export function rehearsalAss(marks:SpeechMark[]){
 const groups=new Map<number,SpeechMark[]>();for(const m of marks){const group=rehearsalCaption(marks,(m.s+m.e)/2);if(group.length)groups.set(group[0].s,group);}
 const lines=[...groups.values()].map(g=>`Dialogue: 0,${assTime(g[0].s)},${assTime(g.at(-1)!.e)},Default,,0,0,0,,${g.map(m=>m.w).join(" ").replace(/[\\{}\r\n]/g," ")}`);
 return `[Script Info]\nScriptType: v4.00+\nPlayResX: 720\nPlayResY: 1280\nWrapStyle: 0\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\nStyle: Default,Verdana,36,&H00FFFFFF,&H00FFFFFF,&H00000000,&H80000000,-1,0,0,0,100,100,0,0,1,3,1,2,50,50,90,1\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n${lines.join("\n")}\n`;
}
export async function probeRehearsal(path:string){
 const configured=process.env.STUDIO_FFPROBE_BINARY;const ff=process.env.STUDIO_FFMPEG_BINARY;
 const binary=configured??(ff?join(dirname(ff),process.platform==="win32"?"ffprobe.exe":"ffprobe"):"ffprobe");
 const {stdout}=await promisify(execFile)(binary,["-v","error","-show_streams","-show_format","-of","json",path],{windowsHide:true,env:mediaEnvironment(),maxBuffer:256000});
 const data=JSON.parse(stdout) as {streams:{codec_type:string;width?:number;height?:number;nb_frames?:string;sample_rate?:string}[];format:{duration:string}};
 const video=data.streams.find(s=>s.codec_type==="video");const audio=data.streams.find(s=>s.codec_type==="audio");
 if(video?.width!==WIDTH||video.height!==HEIGHT||Number(video.nb_frames)!==750||!audio||Math.abs(Number(data.format.duration)-30)>.05)throw new Error("El MP4 no cumple 720×1280, 750 cuadros y audio de 30 segundos.");
 return {width:WIDTH,height:HEIGHT,frames:Number(video.nb_frames),duration:Number(data.format.duration),audio:true};
}
async function encodeLayers(directory:string,name:string,shot:{view:string;start:number;end:number},range:{start:number;end:number},assets:Record<string,string>,signal:AbortSignal){
 const child=spawn(process.env.STUDIO_FFMPEG_BINARY||"ffmpeg",["-nostdin","-hide_banner","-loglevel","error","-y","-f","image2pipe","-vcodec","png","-framerate",String(FPS),"-i","pipe:0","-frames:v",String(range.end-range.start),"-c:v","libx264","-threads","2","-preset","veryfast","-crf","21","-pix_fmt","yuv420p","-an",name],{cwd:directory,windowsHide:true,env:mediaEnvironment(),stdio:["pipe","ignore","pipe"],signal});
 let details="";child.stderr.on("data",chunk=>{details=(details+String(chunk)).slice(-3000);});
 const closed=new Promise<void>((resolve,reject)=>{child.once("error",reject);child.once("close",code=>code===0?resolve():reject(new Error(`Falló la codificación de capas: ${details}`)));});void closed.catch(()=>{});
 child.stdin.on("error",()=>{});
 try{for(let f=range.start;f<range.end;f++){
   signal.throwIfAborted();const svg=renderToStaticMarkup(createElement(RehearsalScene,{assets,view:shot.view,elapsed:Math.max(0,f/FPS-shot.start),duration:shot.end-shot.start}));
   const png=await sharp(Buffer.from(svg)).resize(WIDTH,HEIGHT).png().toBuffer();
   if(!child.stdin.write(png))await Promise.race([once(child.stdin,"drain"),closed.then(()=>{throw new Error("El codificador terminó antes de recibir todos los cuadros.");})]);
  }child.stdin.end();await closed;
 }catch(error){child.kill();throw error;}
}
/** Called only by the app's local export action. Saves a normal render version and Export row. */
export async function renderShortRehearsal(studio:string,pid:string,token:string){
 sharp.concurrency(1);const input=await rehearsalExportInput(studio,pid);const {project,plan,audio,signature}=input;
 const state=rehearsalExportState.parse(asJsonObject(project.config).short_rehearsal_export);
 if(state.token!==token||state.signature!==signature||state.state!=="rendering")throw new Error("La solicitud de exportación cambió; no se monta otra salida.");
 const signal=AbortSignal.timeout(25*60_000);const context={project,signal} as StageContext;const directory=await makeRenderDirectory();let stashed:string|undefined;
 async function progress(value:number,message:string){await writeStudio(studio,async db=>{const p=await findProject(studio,pid,db);if(!p)throw new Error("La copia ya no está activa.");const c=asJsonObject(p.config);const s=rehearsalExportState.parse(c.short_rehearsal_export);if(s.token!==token||s.state!=="rendering")throw new Error("El montaje fue sustituido.");await db.project.update({where:{id:p.id},data:{config:{...c,short_rehearsal_export:{...s,progress:value,message}}}});});}
 try{
  const assets:Record<string,string>={};for(const asset of plan.assets){
   const bytes=await projectBlob(context,asset.path);if(createHash("sha256").update(bytes).digest("hex")!==asset.checksum)throw new Error("Un material del ensayo no coincide con su checksum.");
   if(asset.id==="gag-clip")await writeFile(join(directory,"opening.mp4"),bytes);else assets[asset.id]=`data:image/png;base64,${bytes.toString("base64")}`;
  }
  await writeFile(join(directory,"voice.wav"),await projectBlob(context,audio.pista));const ranges=rehearsalFrameRanges(plan.shots);const clips:string[]=[];
  for(const [i,shot]of plan.shots.entries()){
   const name=`shot-${i}.mp4`;const range=ranges[i];
   if(i===0)await ffmpeg(["-i","opening.mp4","-vf",`scale=${WIDTH}:${HEIGHT}:force_original_aspect_ratio=increase,crop=${WIDTH}:${HEIGHT},fps=${FPS},setsar=1`,"-frames:v",String(range.end-range.start),"-c:v","libx264","-threads","2","-preset","veryfast","-crf","21","-pix_fmt","yuv420p","-an",name],directory,signal);
   else await encodeLayers(directory,name,shot,range,assets,signal);
   clips.push(name);await progress(Math.round((i+1)/plan.shots.length*90),`Montando ${shot.id} de ${plan.shots.length} · sin generación paga`);
  }
  await writeFile(join(directory,"shots.txt"),clips.map(name=>`file '${name}'`).join("\n"));await writeFile(join(directory,"captions.ass"),rehearsalAss(plan.marks));
  await ffmpeg(["-f","concat","-safe","1","-i","shots.txt","-i","voice.wav","-vf","ass=captions.ass","-map","0:v:0","-map","1:a:0","-c:v","libx264","-threads","2","-preset","veryfast","-crf","21","-c:a","aac","-b:a","160k","-pix_fmt","yuv420p","-t","30","-movflags","+faststart","export.mp4"],directory,signal);
  const verified=await probeRehearsal(join(directory,"export.mp4"));await progress(96,"MP4 verificado: 30 s, vertical, audio y 14 planos");
  const fresh=await rehearsalExportInput(studio,pid);if(fresh.signature!==signature)throw new Error("El ensayo cambió durante el montaje.");
  const draft=await stashExport(join(directory,"export.mp4"),signal);stashed=draft.id;
  await writeStudio(studio,async db=>{
   const p=await findProject(studio,pid,db);if(!p)throw new Error("La copia ya no está activa.");const config=asJsonObject(p.config);const current=rehearsalExportState.parse(config.short_rehearsal_export);if(current.token!==token||current.state!=="rendering")throw new Error("La solicitud cambió.");
   const step=p.steps.find(s=>s.key==="render")!;const version=1+Math.max(0,...step.versions.map(v=>v.number));const expires=await registerExport(db,p.id,version,draft);const url=`/api/proyectos/${encodeURIComponent(pid)}/exportacion/${draft.id}`;
   const outputs=asJsonObject({mux:"mp4",exportacion:draft.id,vista:url,descarga:`${url}?descargar=true`,vence:expires.toISOString(),resolucion:[WIDTH,HEIGHT],fps:FPS,duracion:30,planos:plan.shots.length,rehearsal_signature:signature,verified,resumen:"Ensayo del kiosco · 14 planos · George · 30 s"});
   await db.stepVersion.create({data:{stepId:step.id,number:version,params:asJsonObject(step.params),outputs,summary:"Exportación local del ensayo de 30 s",signature,ownSignature:signature,createdAt:new Date()}});
   await db.stepState.update({where:{id:step.id},data:{outputs,activeNumber:version,signature,ownSignature:signature,invalidated:[]}});
   await db.project.update({where:{id:p.id},data:{config:{...config,short_rehearsal_export:{...current,state:"ready",id:draft.id,progress:100,message:"MP4 listo · 30 segundos · 720×1280 · George y subtítulos · USD 0 adicional"}}}});
  });stashed=undefined;
 }finally{if(stashed)await removeExport(stashed).catch(()=>{});await dropRenderDirectory(directory).catch(()=>{});}
}
