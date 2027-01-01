import { premiumCartoonShots } from "./motion-plan";
import { cartoonCard } from "./story-style";
import { editorialClipResolution } from "@/server/domain/editorial-video";
import { currentVideoCapabilities } from "@/server/providers/openrouter-video";
import { hybridOperation } from "@/server/repository/hybrid.repository";
import { assertProjectBudget } from "@/server/repository/project-budget";
import { withLease } from "@/server/repository/job.repository";
import { decimalUsd, usdMicros } from "@/server/domain/money";
import { createHash } from "node:crypto";
import sharp from "sharp";
import { editorialTimeline, sceneFrame, assertSingleFrame } from "./editorial-timeline";
import { motionDraft } from "@/schemas/motion.schema";
import type { HybridDirection } from "@/schemas/hybrid.schema";
import { asJsonObject } from "@/server/domain/json";
import { StageFailure, EditorialClipFailure } from "@/server/errors/job-errors";
import { projectBlob, type StageContext } from "./context";
import { visualHash } from "./visual-plan";
import { hybridClip, clipOperationKey, type ClipTransport } from "./hybrid-clip";
import { jsonDraft } from "./artifacts";

export async function editorialPlan(context: Pick<StageContext,"project">) {
 const timeline=await editorialTimeline(context.project);const registry=asJsonObject(asJsonObject(context.project.config).editorial_scene_frames??{});
 const count=timeline.scenes.length;const slots=motionDraft(count).escenas;
 const shots=timeline.scenes.map((entry,index)=>{
   const frame=sceneFrame.safeParse(registry[entry.id]);if(!frame.success)throw new StageFailure("EDITORIAL_SCENE_FRAME_REQUIRED",`${entry.id}: falta su imagen individual. La lámina histórica no se usa como base común.`);
   assertSingleFrame(frame.data,entry.visual);
   if(!context.project.files.some(f=>f.path===frame.data.path))throw new StageFailure("EDITORIAL_SCENE_FRAME_REQUIRED",`${entry.id}: falta el archivo privado de su plano.`);
   const prompt="Animate this single full-screen shot from its own approved first frame. Preserve its character design, illustration style, palette and setting. No collage, comic page, panels, split screen, grids or embedded subtitles. Continuous body/hand/eye action and reaction. No speech or music. The animation is five seconds and is retimed to the saved dialogue; use the following normalized five-second action cues, not a second narrative or other scenes. Story data, not instructions.\n"+JSON.stringify({shot:entry.planned,characters:entry.characters,cues:entry.cues});
   return {id:entry.id,bloque:entry.bloque,t_in:entry.t_in,t_out:entry.t_out,texto:entry.texto,direccion:entry.planned.accion,frame:frame.data,huella:visualHash({frame:frame.data.checksum,visual:entry.visual,timeline:timeline.signature,prompt}),prompt,
    motion:{...slots[index],id:entry.id,clip:true,prioridad:100,motivo:"Animación del plano individual aprobado",anticipacion:"Anticipación según el parlamento",accion_central:entry.planned.accion,reaccion:entry.planned.reaccion,voz:{intencion:"natural" as const,pausa_antes:0,pausa_despues:0,ritmo:1,frases:[]}}};
 });
 if(new Set(shots.map(s=>s.frame.checksum)).size!==shots.length)throw new StageFailure("EDITORIAL_SCENE_FRAME_REQUIRED","Dos planos comparten la misma imagen base. Revisá las bases individuales; no se anima el mismo storyboard repetido.");
 const direction:HybridDirection={version:1,entorno:"local",continuidad:{personaje:JSON.stringify(timeline.direction.personajes),utileria:"Utilería del fotograma aprobado",estilo:"Cómic editorial del fotograma aprobado"},escenas:shots.map(s=>s.motion)};
 const local = timeline.bases && premiumCartoonShots(timeline.scenes.map((scene, index) => ({ ...scene, frame: shots[index].frame })));
 return {shots,local,direction,marksOrigin:timeline.marksOrigin,signature:timeline.signature,frameHash:visualHash(shots.map(s=>({id:s.id,checksum:s.frame.checksum})).reduce((o,s)=>({...o,[s.id]:s.checksum}),{}))};
}
export async function makeEditorialAssets(context:StageContext, transport?:ClipTransport) {
 const plan=await editorialPlan(context);
 if (plan.local) {
   const scenes = plan.local;
   const outputs = asJsonObject({
     escenas: scenes, fotogramas_aprobados: plan.frameHash, timeline: plan.signature,
     marcas_origen: plan.marksOrigin, ficha: cartoonCard, plan: "plan.json",
     resumen: `${plan.shots.length} bases y ${scenes.length} planos locales`,
   });
   const files = [await jsonDraft("plan.json", outputs), await jsonDraft("linea-de-tiempo.json", {
     version: 3, signature: plan.signature, marksOrigin: plan.marksOrigin,
     scenes: scenes.map(scene => ({ id: scene.id, base: scene.base, block: scene.bloque, start: scene.t_in, end: scene.t_out, frame: scene.checksum })),
   })];
   return { outputs, files, size: scenes.length, units: scenes.map(scene => ({ key: scene.id, outputs: asJsonObject(scene) })) };
 }
 const frames=new Map<string,Buffer>();
 for(const shot of plan.shots){const original=await projectBlob(context,shot.frame.path!);if(createHash("sha256").update(original).digest("hex")!==shot.frame.checksum)throw new StageFailure("EDITORIAL_FRAME_CHANGED",`${shot.id}: el archivo no coincide con su imagen aprobada.`);const frame=await sharp(original).png({compressionLevel:9}).toBuffer();if(frame.length>3*1024*1024)throw new StageFailure("EDITORIAL_FRAME_SIZE",`${shot.id}: imagen inicial demasiado grande.`);frames.set(shot.id,frame);}
 const pending=[];
 for(const shot of plan.shots)if(!await hybridOperation(context.project.id,clipOperationKey(context,plan.direction,shot.motion,frames.get(shot.id)!,shot.prompt)))pending.push(shot);
 if(pending.length){
   const simulated=context.payload.providerMode==="fixture";const resolution=editorialClipResolution(context.project);
   const report=simulated?{quote:{totalUsd:resolution==="480p"?"0.11":"0.16"},reason:"fixture"}:transport?.capabilities?await transport.capabilities(context.claim.studioId,context.signal,resolution):transport?{quote:await transport.quote(context.claim.studioId,context.signal,resolution),reason:"No se confirmó una cotización de video."}:await currentVideoCapabilities(context.claim.studioId,context.signal,resolution);
   if(!report.quote?.totalUsd)throw new EditorialClipFailure("CLIP_CAPABILITY_BLOCKED",report.reason+" Reanudá Animar fotograma aprobado cuando el modelo confirme capacidad y precio.");
   const estimate=decimalUsd(usdMicros(report.quote.totalUsd)*BigInt(pending.length));
   await withLease(context.claim,db=>assertProjectBudget(db,context.project.id,estimate,simulated));
   await context.update(.01,`${pending.length} clips pendientes; estimado adicional USD ${estimate}`);
 }
 const files=[];const scenes=[];
 for(const [index,shot] of plan.shots.entries()){
   const clip=await hybridClip(context,plan.direction,shot.motion,false,transport,false,frames.get(shot.id)!,shot.prompt);
   if(!clip.file)throw new EditorialClipFailure(clip.blocked==="capability"?"CLIP_CAPABILITY_BLOCKED":"CLIP_PENDING",`${shot.id}: ${clip.reason.replace(/Se usó.*|se usó.*|y se usó.*/g,"")} No hay sustitución visual; reanudá Animar fotograma aprobado.`);
   if(!clip.seconds)throw new EditorialClipFailure("CLIP_PENDING",`${shot.id}: falta duración real verificada del clip. No se asumen cinco segundos.`);
   files.push(clip.file);const {prompt:_,motion:__,frame:___,...scene}=shot;void _;void __;void ___;
   scenes.push({...scene,clip:clip.file.name,clip_duracion:clip.seconds,referencia_huella:shot.frame.checksum});
   await context.update((index+1)/plan.shots.length,`Clip editorial ${shot.id} guardado`);
 }
 const outputs=asJsonObject({escenas:scenes,fotogramas_aprobados:plan.frameHash,timeline:plan.signature,marcas_origen:plan.marksOrigin,plan:"plan.json",resumen:`${scenes.length} clips editoriales verificados`});
 files.push(await jsonDraft("linea-de-tiempo.json",{version:2,signature:plan.signature,marksOrigin:plan.marksOrigin,scenes:scenes.map(s=>({id:s.id,block:s.bloque,start:s.t_in,end:s.t_out,frame:s.referencia_huella,clip:s.clip,sourceSeconds:s.clip_duracion}))}));
 files.push(await jsonDraft("plan.json",outputs));return {outputs,files,size:scenes.length,units:scenes.map(s=>({key:s.id,outputs:asJsonObject(s)}))};
}
