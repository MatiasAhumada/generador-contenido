import "dotenv/config";
import sharp from "sharp";
import { createHash } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";
import { findProject, insertProject } from "@/server/repository/project.repository";
import { projectBlob, type StageContext } from "@/server/pipeline/context";
import { sourceAudio } from "@/server/pipeline/visual-plan";
import { draftArtifact } from "@/server/pipeline/artifacts";
import { asJsonObject } from "@/server/domain/json";
import { rehearsalConfig, viewShortRehearsal } from "@/server/services/short-rehearsal.service";
import { projectBudgetView } from "@/server/repository/project-budget";
import { planRehearsal } from "@/lib/short-rehearsal";

// Explicit local preparation. No provider submission, job creation, remote write or export.
const db=getPrisma();
try {
 const source=await db.project.findFirstOrThrow({where:{publicId:process.argv[2]??"el_qr_del_kiosco_comedia_argentina_de_30_segundos_vertical_9_16_comic_editorial_2d_expresivo_como",trashedAt:null}});
 const prior=await db.project.findFirst({where:{studioId:source.studioId,trashedAt:null,config:{path:["short_rehearsal","source"],equals:source.publicId}}});
 if(prior){console.log(JSON.stringify({reused:true,url:`/shorts?proyecto=${prior.publicId}`,plan:await viewShortRehearsal(source.studioId,prior.publicId)}));}
 else {
 const original=(await findProject(source.studioId,source.publicId))!;
 if(await db.job.count({where:{projectId:source.id,state:{in:["queued","running"]}}}))throw new Error("El original tiene un trabajo activo; esperá a que termine.");
 const audio=await sourceAudio(original);const registry=asJsonObject(asJsonObject(original.config).editorial_scene_frames);
 const frame=async(id:string)=>projectBlob({project:original,signal:AbortSignal.timeout(30000)} as StageContext,String(asJsonObject(registry[id]).path));
 const [actors,phone]=await Promise.all([frame("S007"),frame("S004")]);
 const assets:{id:string;path:string;checksum:string;sourceChecksum:string;bytes:bigint}[]=[];
 async function layer(id:string,bytes:Buffer,polygon?:string,sourceBytes=bytes){
  const rendered=polygon?await sharp(bytes).composite([{input:Buffer.from(`<svg width="720" height="1280"><polygon points="${polygon}" fill="white"/></svg>`),blend:"dest-in"}]).png().toBuffer():bytes;
  const file=await draftArtifact(`${id}.png`,rendered);assets.push({id,path:`ensayo/capas/${id}.png`,checksum:file.checksum,sourceChecksum:createHash("sha256").update(sourceBytes).digest("hex"),bytes:file.bytes});
 }
 // All character pieces come from the same approved base: hair and clothing never switch.
 await layer("client-body",actors,"521,604 605,587 715,655 720,1280 532,1280 525,1050 542,955 563,905 553,844 534,774");
 await layer("client-head",actors,"393,384 432,350 496,340 559,350 614,375 647,418 661,467 642,524 619,590 568,629 526,615 514,562 472,570 442,547 448,521 420,497 426,466 409,444");
 await layer("client-arm",actors,"411,782 448,776 479,787 508,816 550,835 579,856 584,899 564,942 521,950 483,926 440,914 396,934 349,938 328,915 338,890 384,872 392,840 373,813");
 await layer("merchant-body",actors,"0,663 48,673 96,709 144,769 142,833 119,893 72,950 0,1007");
 await layer("merchant-head",actors,"0,470 52,450 105,461 159,482 184,520 181,554 201,579 201,600 178,613 190,634 178,659 147,681 104,691 52,681 0,659");
 await layer("merchant-arm",actors,"0,939 72,908 130,878 196,855 250,838 293,819 316,825 300,855 330,868 357,884 399,889 417,901 385,928 343,942 300,942 249,944 191,958 113,990 0,1008");
 await layer("phone",phone,"26,304 294,296 369,314 452,977 438,1017 151,1091 116,1065 7,366");
 await layer("bag",phone,"448,596 551,619 619,594 720,700 720,995 601,1024 501,955 468,841");
 await layer("alfajor",actors,"315,833 372,812 427,831 428,878 367,901 316,876");
 // Saved wall/counter textures become a single set; no generated background or character.
 const wall=await sharp(actors).extract({left:206,top:20,width:325,height:290}).resize(720,1280,{fit:"fill"}).png().toBuffer();await layer("wall",wall,undefined,actors);
 const counter=await sharp(phone).extract({left:0,top:1110,width:720,height:170}).resize(720,360).png().toBuffer();await layer("counter",counter,undefined,phone);
 const sourceFiles=await db.projectArtifact.findMany({where:{projectId:source.id},include:{artifact:true}});
 const clip=sourceFiles.find(f=>f.path==="pasos/assets/v1/S004.mp4");if(!clip)throw new Error("Falta el clip protagonista guardado.");
 assets.push({id:"gag-clip",path:clip.path,checksum:clip.artifact.checksum,sourceChecksum:clip.artifact.checksum,bytes:clip.artifact.bytes});
 const all=["wall","counter","client-body","client-head","client-arm","merchant-body","merchant-head","merchant-arm","phone","bag","alfajor"];
 const rows=[
  [0,"start","phone","El celular de frente ya muestra la papa bailando","El orgullo del pago equivocado se oye sobre el gag","Baile del clip guardado a velocidad original"],
  [2,"start","merchant","El kiosquero acerca su teléfono sin cobro","Levanta la ceja y niega al cliente","Brazo ofrece teléfono y cabeza niega"],
  [5,"end","two","El cliente alcanza el alfajor y el kiosquero lo retira suavemente","La compra queda pendiente sobre el mostrador","Dos brazos se cruzan y el alfajor cambia de posición"],
  [6,"start","client","El cliente protesta y gira hacia el paquete","Busca confirmar qué escaneó","Cabeza se inclina y mano busca la bolsa"],
  [10,"start","scan","El teléfono apunta al QR del paquete de papas","El escaneo abre un video","Mano alinea teléfono con paquete y la pantalla cambia"],
  [11,"end","bag","El cliente gira la bolsa y señala su QR","La papa impresa delata el error","Paquete gira de lado y dedo sigue el QR"],
  [12,"start","phone","Acerca el supuesto comprobante: es la papa en el teléfono","El kiosquero se inclina a inspeccionarlo","Teléfono avanza y la papa mueve brazos y piernas"],
  [16,"start","client","El cliente mira la pantalla y pierde la sonrisa","Levanta la ceja al descubrir que baila","Cabeza retrocede y brazo queda suspendido"],
  [19,"end","phone","La papa alterna pasos al lado de la bolsa escaneada","El contraste video y pago queda visible","Baile de capas y bolsa cae sobre mostrador"],
  [20,"start","merchant","El kiosquero señala las papas y explica la confusión","El cliente baja la cabeza avergonzado","Dedo señala paquete y cabeza asiente"],
  [23,"end","correct","El kiosquero desliza el QR correcto y aparta las papas","El cliente lo escanea al decir ahí va","Brazo ofrece QR y teléfono lo sigue"],
  [26,"start","payment","El cliente confirma y ambos teléfonos muestran el pago","El kiosquero comprueba el ingreso antes de entregar","Dedo toca, aparece tilde y el kiosquero asiente"],
  [28,"start","delivery","El kiosquero entrega el alfajor mientras dice el remate","El cliente lo recibe con una sonrisa","Alfajor pasa entre manos sobre el mostrador"],
  [32,"end","laugh","El cliente guarda el teléfono, ve de nuevo la papa y se ríe","El kiosquero acompaña la risa y retira la bolsa","Hombros suben, cabezas asienten y manos recogen compra"],
 ] as const;
 const budget=await db.$transaction(tx=>projectBudgetView(tx,source.id,false));
 const fingerprint=createHash("sha256").update(JSON.stringify({config:original.config,steps:original.steps,files:sourceFiles.map(f=>[f.path,f.artifact.checksum])})).digest("hex");
 const config=rehearsalConfig.parse({version:1,source:source.publicId,sourceFingerprint:fingerprint,sourceCommitted:Number(budget.committed),assets:assets.map(({bytes:_,...asset})=>{void _;return asset;}),continuity:{character:"Pibe y kiosquero recortados exclusivamente de la base S007 aprobada; mismo pelo en todos los planos",wardrobe:"Camisa turquesa del pibe; camisa naranja y anteojos del kiosquero",props:["teléfono","bolsa de papas","alfajor","QR de cobro"]},endingAction:rows.at(-1)![3],shots:rows.map(([word,edge,view,action,reaction,motion],i)=>({id:`P${String(i+1).padStart(3,"0")}`,word,edge,view,action,reaction,motion,layers:i===0?["gag-clip"]:all,paidVideo:false}))});
 planRehearsal({duration:audio.duracion,marks:audio.palabras,marksOrigin:audio.estimadas===false?"provider":"unknown",...config});
 const copy=await db.$transaction(async tx=>{
  const current=await tx.project.findUniqueOrThrow({where:{id:source.id}});if(current.revision!==source.revision)throw new Error("El original cambió durante la preparación.");
  const project=await insertProject(tx,source.studioId,"El QR del kiosco · ensayo 30 s por voz",asJsonObject({...asJsonObject(source.config),short_rehearsal:config}),{},source.presetId??undefined,sourceFiles.map(f=>({path:f.path,artifactId:f.artifactId})));
  await tx.project.update({where:{id:project.id},data:{budgetUsd:0}});
  for(const step of original.steps){if(step.key==="render")continue;const dest=project.steps.find(s=>s.key===step.key)!;await tx.stepState.update({where:{id:dest.id},data:{params:step.params??Prisma.JsonNull,paramsExact:step.paramsExact,outputs:step.outputs??Prisma.JsonNull,metadata:step.metadata??Prisma.JsonNull,signature:step.signature,ownSignature:step.ownSignature,invalidated:step.invalidated}});for(const version of await tx.stepVersion.findMany({where:{stepId:step.id}})){const {id:_,stepId:__,...v}=version;void _;void __;await tx.stepVersion.create({data:{...v,params:v.params??Prisma.JsonNull,outputs:v.outputs??Prisma.JsonNull,summary:v.summary??Prisma.JsonNull,stepId:dest.id}});}await tx.stepState.update({where:{id:dest.id},data:{activeNumber:step.activeNumber}});}
  for(const asset of assets.filter(a=>a.id!=="gag-clip")){const media=await tx.mediaArtifact.upsert({where:{studioId_checksum:{studioId:source.studioId,checksum:asset.checksum}},create:{studioId:source.studioId,checksum:asset.checksum,bytes:asset.bytes},update:{}});await tx.projectArtifact.create({data:{projectId:project.id,path:asset.path,artifactId:media.id}});}
  return project;
 },{timeout:30000});
 console.log(JSON.stringify({created:true,url:`/shorts?proyecto=${copy.publicId}`,plan:await viewShortRehearsal(source.studioId,copy.publicId)}));
 }
}finally{await db.$disconnect();}
