import "dotenv/config";
import assert from "node:assert/strict";
import {test} from "node:test";
import {getPrisma} from "@/lib/prisma";
import {exportId, exportPath} from "@/server/storage/exports";
import {rehearsalFrameRanges,rehearsalAss,probeRehearsal} from "@/server/pipeline/rehearsal-render";
import {viewRehearsalExport,startRehearsalExport} from "@/server/services/rehearsal-export.service";
test("fronteras de fotogramas conservan 30 s y subtítulos por marcas",()=>{
 const ranges=rehearsalFrameRanges([{start:0,end:1.72},{start:1.72,end:11.07},{start:11.07,end:30}]);assert.deepEqual(ranges,[{start:0,end:43},{start:43,end:277},{start:277,end:750}]);
 const ass=rehearsalAss([{w:"Mirá,",s:11.07,e:11.63},{w:"comprobante.",s:12.11,e:13.07}]);assert.match(ass,/0:00:11.07/);assert.match(ass,/0:00:13.07/);assert.match(ass,/Mirá,/);
});
test("MP4 real registrado en la app: formato, audio, reutilización y cero gasto",{skip:process.env.STUDIO_VERIFY_QR_EXPORT!=="1",timeout:60000},async()=>{
 const db=getPrisma();try{const p=await db.project.findFirstOrThrow({where:{publicId:"el_qr_del_kiosco_ensayo_30_s_por_voz",trashedAt:null}});const view=await viewRehearsalExport(p.studioId,p.publicId);assert.equal(view.state,"ready");assert.ok("id" in view);const id=exportId.parse(view.id);const row=await db.export.findUniqueOrThrow({where:{id}});assert.equal(row.projectId,p.id);
 const before={exports:await db.export.count({where:{projectId:p.id}}),costs:await db.costEvent.count(),operations:await db.jobOperation.count(),jobs:await db.job.count()};assert.deepEqual(await probeRehearsal(exportPath(id)),{width:720,height:1280,frames:750,duration:30,audio:true});
 const reused=await startRehearsalExport(p.studioId,p.publicId);assert.ok("id" in reused&&reused.id===id);assert.equal(reused.state,"ready");assert.equal(reused.cost,0);assert.equal(reused.download,`${reused.url}?descargar=true`);
 assert.deepEqual({exports:await db.export.count({where:{projectId:p.id}}),costs:await db.costEvent.count(),operations:await db.jobOperation.count(),jobs:await db.job.count()},before);console.log(JSON.stringify({id,url:reused.url,download:reused.download,bytes:String(row.bytes),...before}));
 }finally{await db.$disconnect();}
});
