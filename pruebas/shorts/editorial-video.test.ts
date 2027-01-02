import { testCartoonProduction } from "./cartoon-production";
import { actSceneFrame, type SceneFrameTransport } from "@/server/services/editorial-scene-frames.service";
import { editorialTimeline } from "@/server/pipeline/editorial-timeline";
import { findProject } from "@/server/repository/project.repository";
import { EditorialClipFailure } from "@/server/errors/job-errors";
import { loadGeneration } from "@/server/repository/generation.repository";
import { jobPayload } from "@/server/domain/job";
import { editorialPlan } from "@/server/pipeline/editorial-assets";
import { hybridClip, type ClipTransport } from "@/server/pipeline/hybrid-clip";
import { videoQuote, HYBRID_VIDEO_MODEL } from "@/server/providers/openrouter-video";
import { readBlob } from "@/server/storage/media";
import "dotenv/config";
import assert from "node:assert/strict";
import { test } from "node:test";
import { randomBytes } from "node:crypto";
import { readdir, readFile, mkdir, copyFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { execFileSync } from "node:child_process";
import pg from "pg";
import sharp from "sharp";
import { getPrisma } from "@/lib/prisma";
import { createShort } from "@/server/services/short.service";
import { editStep, getProject } from "@/server/services/project.service";
import { changeShortSetup } from "@/server/services/short-setup.service";
import { editProviderKeys } from "@/server/services/provider.service";
import { enqueueJob } from "@/server/services/job.service";
import { createJobInput } from "@/server/domain/job";
import { claimJob, closeJob } from "@/server/repository/job.repository";
import { executeJob } from "@/server/worker/queue";
import { draftArtifact } from "@/server/pipeline/artifacts";
import { actEditorialFrame } from "@/server/services/editorial-frame.service";
import { asJsonObject } from "@/server/domain/json";

test("fotograma aprobado -> clips -> composición -> MP4 con voz existente; sin regenerar etapas previas",{timeout:480000},async()=>{
 const suffix=randomBytes(6).toString("hex");const name=`delta_editorial_video_test_${suffix}`;
 const url=new URL(process.env.DATABASE_URL!);assert.ok(["localhost","127.0.0.1","[::1]"].includes(url.hostname));const adminUrl=new URL(url);adminUrl.pathname="/postgres";url.pathname=`/${name}`;
 const admin=new pg.Client({connectionString:adminUrl.href});await admin.connect();await admin.query(`CREATE DATABASE "${name}"`);
 const root=resolve(".local/editorial-video-qa",suffix);await mkdir(root,{recursive:true});
 Object.assign(process.env,{DATABASE_URL:url.href,STUDIO_PROVIDER_MODE:"fixture",STUDIO_MEDIA_ROOT:join(root,"media"),STUDIO_EXPORT_ROOT:join(root,"exports"),STUDIO_SECRET_KEY:randomBytes(32).toString("base64"),STUDIO_FIXTURE_DELAY_MS:"0",STUDIO_PROVIDER_ACCOUNTS:"{}",R2_ENDPOINT:"",R2_ACCESS_KEY_ID:"",R2_SECRET_ACCESS_KEY:"",R2_BUCKET_NAME:""});
 const sql=new pg.Client({connectionString:url.href});await sql.connect();
 try {
  for(const f of (await readdir("prisma/migrations",{withFileTypes:true})).filter(f=>f.isDirectory()).sort((a,b)=>a.name.localeCompare(b.name)))await sql.query(await readFile(join("prisma/migrations",f.name,"migration.sql"),"utf8"));
  const db=getPrisma();const studio=await db.studio.create({data:{owner:{create:{username:`editorial-${suffix}`,passwordHash:"fixture-unused"}}}});
  await editProviderKeys(studio.id,{openrouter:"fixture-only",cartesia:"fixture-only"});await changeShortSetup(studio.id,{accion:"completar_simulacion"},new AbortController().signal);
  const created=await createShort(studio.id,{idea:"Una vecina descubre el misterio de la pantalla del ascensor",duracion:30,estilo:"comic",flujo_idea_v2:true});const pid=created.proyecto.id;
  await editStep(studio.id,pid,"render",{params:{ancho:360,alto:640,fps:12}});
  const settings={leaseMs:600000,heartbeatMs:5000,pollMs:1000,fixtureDelayMs:0};
  async function run(id:string, expected = "succeeded"){const claim=await claimJob(settings.leaseMs);assert.ok(claim);assert.equal(claim.id,id);await executeJob(claim,settings,new AbortController().signal);const job=await db.job.findUniqueOrThrow({where:{id}});assert.equal(job.state,expected,job.state);return job;}
  const voice=await enqueueJob(studio.id,createJobInput.parse({proyecto:pid,tipo:"pipeline",opciones:{selected:["revision_audio"],mode:"pendientes"}}));await run(voice.trabajo_id);
  const project=await db.project.findFirstOrThrow({where:{studioId:studio.id,publicId:pid}});
  const before=await db.stepState.findMany({where:{projectId:project.id,key:{in:["guion","voz","revision_audio"]}},select:{key:true,activeNumber:true}});
  const bytes=await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="720" height="1280"><defs><pattern id="p" width="70" height="70" patternUnits="userSpaceOnUse"><rect width="70" height="70" fill="#123a52"/><circle cx="20" cy="20" r="17" fill="#efab45"/></pattern></defs><rect width="720" height="1280" fill="url(#p)"/></svg>')).webp().toBuffer();const frame=await draftArtifact("fixture.webp",bytes);const path=`editorial/${frame.checksum}.webp`;
  const artifact=await db.mediaArtifact.create({data:{studioId:studio.id,checksum:frame.checksum,bytes:frame.bytes}});await db.projectArtifact.create({data:{projectId:project.id,path,artifactId:artifact.id}});
  await db.project.update({where:{id:project.id},data:{config:{...asJsonObject(project.config),fotograma_editorial:{id:"fixture-approved",estado:"aprobado",checksum:frame.checksum,path,modelo:"fixture",estimado:"0.018",real:null,simulado:true}}}});
  const timeline=await editorialTimeline((await findProject(studio.id,pid))!);const frames:Record<string,unknown>={};
  for(const [index,shot] of timeline.scenes.entries()){
   let collage=index===1;const transport:SceneFrameTransport={image:async input=>{assert.equal(input.references.length,index===0?0:1);const data=JSON.parse(input.prompt.split("\n").at(-1)!);assert.equal(data.scene.id,shot.id);assert.equal(data.scene.accion,shot.planned.accion);return{bytes:index===0?bytes:await sharp(bytes).modulate({brightness:1-index*.1}).webp().toBuffer(),cost:undefined};},review:async()=>({layout:collage?"collage":"single",captions:false})};
   let quoted=await actSceneFrame(studio.id,pid,shot.id,"cotizar");let q=quoted.scenes.find(s=>s.id===shot.id)!.quote!;let generated=await actSceneFrame(studio.id,pid,shot.id,"generar",q.token,transport);let frame=generated.scenes.find(s=>s.id===shot.id)!.frame!;
   if(collage){assert.equal(frame.estado,"rechazado");await assert.rejects(actSceneFrame(studio.id,pid,shot.id,"aprobar",frame.id,transport));collage=false;quoted=await actSceneFrame(studio.id,pid,shot.id,"cotizar");q=quoted.scenes.find(s=>s.id===shot.id)!.quote!;generated=await actSceneFrame(studio.id,pid,shot.id,"generar",q.token,transport);frame=generated.scenes.find(s=>s.id===shot.id)!.frame!;}
   await actSceneFrame(studio.id,pid,shot.id,"aprobar",frame.id,transport);frames[shot.id]=frame;
  }
  assert.equal(new Set(Object.values(frames).map(f=>(f as {checksum:string}).checksum)).size,timeline.scenes.length);
  const queued=await actEditorialFrame(studio.id,pid,"animar","fixture-approved");assert.ok("trabajo_id" in queued);const rendered=await run(queued.trabajo_id as string);assert.deepEqual(rendered.steps,["assets","callouts","render"]);
  assert.deepEqual(await db.stepState.findMany({where:{projectId:project.id,key:{in:["guion","voz","revision_audio"]}},select:{key:true,activeNumber:true}}),before);
  const assetsState=await db.stepState.findFirstOrThrow({where:{projectId:project.id,key:"assets"}});const assetScenes=asJsonObject(assetsState.outputs).escenas as {t_in:number;t_out:number;referencia_huella:string}[];assert.deepEqual(assetScenes.map(s=>[s.t_in,s.t_out]),timeline.scenes.map(s=>[s.t_in,s.t_out]));
  const detail=await getProject(studio.id,pid);assert.ok(detail.video.vista);const ops=await db.jobOperation.findMany({where:{job:{projectId:project.id},key:{startsWith:"editorial:"}}});assert.equal(ops.length,timeline.scenes.length);assert.ok(ops.every(op=>op.state==="completed"));
  const files=await readdir(join(root,"exports"),{recursive:true});const mp4=files.find(f=>f.endsWith(".mp4"));assert.ok(mp4);const output=join(root,"editorial-fixture.mp4");await copyFile(join(root,"exports",mp4),output);
  const probe=JSON.parse(execFileSync("ffprobe",["-v","error","-show_streams","-show_format","-of","json",output],{encoding:"utf8",windowsHide:true}));assert.ok(probe.streams.some((s:{codec_type:string})=>s.codec_type==="audio"));assert.equal(probe.streams[0].width,360);const duration = Number(probe.format.duration);
  assert.ok(Math.abs(duration - timeline.audio.duracion) < 0.2, "El MP4 debe conservar la duración de la voz medida");
  console.log(`APP_MP4_FIXTURE=${output}`);
  const control=await enqueueJob(studio.id,createJobInput.parse({proyecto:pid,tipo:"pipeline",opciones:{selected:["assets"],mode:"todo"}}));let claim=await claimJob(settings.leaseMs);assert.ok(claim);assert.equal(claim.id,control.trabajo_id);
  const generation=await loadGeneration(claim);const payload=jobPayload.parse(generation.job.payload);payload.providerMode="live";let context={...generation,claim,payload,signal:new AbortController().signal,update:async()=>{}};
  const plan=await editorialPlan(context);const plate=await sharp(bytes).png().toBuffer();const clipBytes=await readBlob(asJsonObject(ops[0].receipt).checksum as string);
  const quote=videoQuote.parse({model:HYBRID_VIDEO_MODEL,provider:"controlled",canonical:"controlled",seconds:5,resolution:"720p",aspect:"9:16",outputUsd:"0.15",inputUsd:"0.01",totalUsd:"0.16",checkedAt:new Date().toISOString(),simulated:false});let submits=0,throwPoll=true;
  const transport:ClipTransport={quote:async()=>quote,submit:async(_studio,_quote,_prompt,first)=>{submits++;assert.deepEqual(first,plate);return{id:"controlled-remote",polling_url:"https://openrouter.ai/api/v1/videos/controlled-remote",status:"pending"};},poll:async()=>{if(throwPoll)throw new Error("controlled interruption");return{id:"controlled-remote",polling_url:"https://openrouter.ai/api/v1/videos/controlled-remote",status:"completed",unsigned_urls:["https://openrouter.ai/api/v1/videos/controlled-remote/content"],usage:{cost:"0.16"}};},download:async()=>clipBytes,pause:async()=>{}};
  const shot=plan.shots[0];
  const blocked=await hybridClip(context,plan.direction,shot.motion,false,{...transport,quote:async()=>null},false,plate,shot.prompt);assert.equal(blocked.blocked,"capability");assert.equal(submits,0);
  const interrupted=await hybridClip(context,plan.direction,shot.motion,false,transport,false,plate,shot.prompt);assert.equal(interrupted.file,undefined);assert.equal(submits,1);
  await closeJob(claim,new EditorialClipFailure("CLIP_PENDING","Interrupción controlada, ID conservado"));
  assert.equal((await db.job.findUniqueOrThrow({where:{id:claim.id}})).state,"failed");
  const retryJob=await enqueueJob(studio.id,createJobInput.parse({proyecto:pid,tipo:"pipeline",opciones:{selected:["assets"],mode:"todo"}}));
  claim=await claimJob(settings.leaseMs);assert.ok(claim);assert.equal(claim.id,retryJob.trabajo_id);context={...await loadGeneration(claim),claim,payload,signal:new AbortController().signal,update:async()=>{}};
  throwPoll=false;const resumed=await hybridClip(context,plan.direction,shot.motion,false,transport,false,plate,shot.prompt);assert.ok(resumed.file);assert.equal(submits,1);
  const reused=await hybridClip(context,plan.direction,shot.motion,false,transport,false,plate,shot.prompt);assert.equal(reused.file?.checksum,resumed.file?.checksum);assert.equal(submits,1);
  const liveOps=await db.jobOperation.findMany({where:{job:{projectId:project.id},simulated:false,key:{startsWith:"editorial:"}}});assert.equal(liveOps.length,1);assert.equal(liveOps[0].state,"completed");
  assert.equal(await db.costEvent.count({where:{operationKey:`${liveOps[0].jobId}:${liveOps[0].key}`}}),1);
  const unknown={...transport,submit:async()=>{submits++;throw new Error("timeout before remote ID");}};
  const second=plan.shots[1];await hybridClip(context,plan.direction,second.motion,false,unknown,false,plate,second.prompt);assert.equal(submits,2);
  await hybridClip(context,plan.direction,second.motion,false,unknown,false,plate,second.prompt);assert.equal(submits,2);
  await closeJob(claim,new EditorialClipFailure("CLIP_PENDING","Sin ID confirmado; no se reenvía"));

  await testCartoonProduction(studio.id, run);
 }finally{await getPrisma().$disconnect();await sql.end();assert.match(name,/^delta_editorial_video_test_[a-f0-9]{12}$/);await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`);await admin.end();}
});
