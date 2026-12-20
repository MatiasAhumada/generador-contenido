import "dotenv/config";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { getPrisma } from "@/lib/prisma";
import { viewShortRehearsal, rehearsalConfig } from "@/server/services/short-rehearsal.service";
import { asJsonObject } from "@/server/domain/json";
import { findProject } from "@/server/repository/project.repository";
import { sourceAudio } from "@/server/pipeline/visual-plan";
import { projectBlob, type StageContext } from "@/server/pipeline/context";
import { rehearsalCaption } from "@/lib/short-rehearsal";
import { RehearsalScene } from "@/components/studio/short-rehearsal-scene";
import { planJob } from "@/server/services/job.service";
import { createJobInput } from "@/server/domain/job";
import { assertProjectBudget } from "@/server/repository/project-budget";
import { durationFor } from "@/server/providers/cartesia";
import { wavPcm } from "@/server/pipeline/audio";
import { shortsForStudio } from "@/server/services/short.service";

test("ensayo local real: copia, voz, 14 cortes, continuidad, movimiento y cero generaciones",{skip:process.env.STUDIO_VERIFY_QR_REHEARSAL!=="1",timeout:60000},async()=>{
 const db=getPrisma();try{
 const copy=await db.project.findFirstOrThrow({where:{publicId:"el_qr_del_kiosco_ensayo_30_s_por_voz",trashedAt:null}});
 const config=rehearsalConfig.parse(asJsonObject(copy.config).short_rehearsal);
 const original=(await findProject(copy.studioId,config.source))!;const project=(await findProject(copy.studioId,copy.publicId))!;
 assert.notEqual(copy.id,original.id);assert.equal(asJsonObject(original.config).short_rehearsal,undefined);
 for(const key of ["guion","voz","revision_audio"])assert.deepEqual(project.steps.find(s=>s.key===key)!.outputs,original.steps.find(s=>s.key===key)!.outputs);
 const before={jobs:await db.job.count(),costs:await db.costEvent.count(),operations:await db.jobOperation.count()};const exportsBefore=await db.export.count({where:{projectId:copy.id}});
 const plan=await viewShortRehearsal(copy.studioId,copy.publicId);assert.equal(plan.duration,30);assert.equal(plan.shots.length,14);assert.equal(plan.shots[0].start,0);assert.equal(plan.shots.at(-1)!.end,30);assert.equal(plan.cost.additional,0);
 const library=await shortsForStudio(copy.studioId,0,copy.publicId);assert.ok(library.shorts.some(s=>s.id===copy.publicId));assert.ok(library.shorts.some(s=>s.id===original.publicId));
 const audio=await sourceAudio(project);assert.equal(audio.estimadas,false);assert.equal(durationFor(wavPcm(await projectBlob({project,signal:AbortSignal.timeout(30000)} as StageContext,audio.pista))),30);
 for(const [i,s] of plan.shots.entries()){assert.ok(s.end>s.start);if(i)assert.equal(s.start,plan.shots[i-1].end);assert.ok(plan.marks.some(m=>m.s===s.start||m.e===s.start)||s.start===0);}
 assert.equal(plan.shots.find(s=>s.start===11.07)!.view,"phone");assert.equal(plan.shots[0].view,"phone");assert.equal(plan.shots.filter(s=>s.layers.includes("gag-clip")).length,1);
 const characterSources=config.assets.filter(a=>/^(client|merchant)-/.test(a.id)).map(a=>a.sourceChecksum);assert.equal(new Set(characterSources).size,1);
 const sources=Object.fromEntries(plan.assets.map(a=>[a.id,a.url]));
 for(const view of new Set(plan.shots.slice(1).map(s=>s.view))){const frame=(elapsed:number)=>renderToStaticMarkup(createElement(RehearsalScene,{assets:sources,view,elapsed,duration:2}));assert.notEqual(frame(.1).replace(/_R_\w+_/g,"ID"),frame(1.1).replace(/_R_\w+_/g,"ID"));assert.ok(!frame(.1).includes("<foreignObject"));}
 assert.deepEqual(rehearsalCaption(plan.marks,4),[]);assert.equal(rehearsalCaption(plan.marks,11.8).map(w=>w.w).join(" "),"Mirá, tengo el comprobante.");
 await assert.rejects(planJob(copy.studioId,createJobInput.parse({proyecto:copy.publicId,tipo:"pipeline"})),{code:"REHEARSAL_READ_ONLY"});
 await assert.rejects(db.$transaction(tx=>assertProjectBudget(tx,copy.id,"0.01",false)),{code:"REHEARSAL_READ_ONLY"});
 assert.equal(await db.job.count({where:{projectId:copy.id}}),0);assert.equal(await db.costEvent.count({where:{projectId:copy.id}}),0);assert.equal(await db.export.count({where:{projectId:copy.id}}),exportsBefore);
 assert.deepEqual({jobs:await db.job.count(),costs:await db.costEvent.count(),operations:await db.jobOperation.count()},before);
 console.log(JSON.stringify({url:`/shorts?proyecto=${copy.publicId}`,original:original.publicId,shots:plan.shots.length,originalCommitted:plan.cost.committedOriginal,additional:0,activeJobs:await db.job.count({where:{state:{in:["queued","running"]}}})}));
 }finally{await db.$disconnect();}
});
