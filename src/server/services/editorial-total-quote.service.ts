import { spendingMode, narrationCharacters, spendingSignature } from "@/server/domain/production-spending";
import { resolveAutomaticVoice } from "@/server/domain/automatic-voice-choice";
import { fixtureVoiceRates } from "@/constants/production-cost.constant";
import { voiceOptions } from "@/server/pipeline/text";
import { speechRate } from "@/server/repository/accounting.repository";
import { spendingPolicy, withFee } from "@/server/domain/spending";
import { editorialClipResolution } from "@/server/domain/editorial-video";
import type { ClipResolution } from "@/server/providers/openrouter-video";
import sharp from "sharp";
import { asJsonObject } from "@/server/domain/json";
import { imageOptions } from "@/server/domain/visual";
import { decimalUsd, usdMicros, voiceCost } from "@/server/domain/money";
import { findProject, type ProjectDetails } from "@/server/repository/project.repository";
import { writeStudio } from "@/server/repository/studio.repository";
import { projectBudgetView } from "@/server/repository/project-budget";
import { hybridOperation } from "@/server/repository/hybrid.repository";
import { referenceImageQuote } from "@/server/providers/reference-image";
import { currentVideoCapabilities } from "@/server/providers/openrouter-video";
import { editorialTimeline,sceneFrame } from "@/server/pipeline/editorial-timeline";
import { editorialPlan } from "@/server/pipeline/editorial-assets";
import { clipOperationKey } from "@/server/pipeline/hybrid-clip";
import { projectBlob,type StageContext } from "@/server/pipeline/context";
import { providerMode } from "@/server/config/worker";
import { notFound } from "@/server/http/route";
export function quoteTotals(images:{refs:number;pending:boolean}[],clips:number,zero:string|null,one:string|null,clip:string|null,available:string,feeBps=0){
 const pending=images.filter(s=>s.pending);if((clips>0&&clip==null)||pending.some(s=>(s.refs?one:zero)==null))return {imagesUsd:null,clipsUsd:null,totalUsd:null,fits:false};
 const imageTotal=pending.reduce((sum,s)=>sum+usdMicros((s.refs?one:zero)!),0n);const videoTotal=usdMicros(clip ?? "0")*BigInt(clips);
 const grossImages=pending.reduce((sum,s)=>sum+usdMicros(withFee((s.refs?one:zero)!,feeBps)),0n);
 const total=grossImages+usdMicros(withFee(clip ?? "0",feeBps))*BigInt(clips);
 const feesUsd=decimalUsd(total-imageTotal-videoTotal);
 return {feesUsd,imagesUsd:decimalUsd(imageTotal),clipsUsd:decimalUsd(videoTotal),totalUsd:decimalUsd(total),fits:total<=usdMicros(available)};
}
import type { QuoteTransport } from "@/interfaces/media.interface";
export type { QuoteTransport };
const live:QuoteTransport={image:referenceImageQuote,video:currentVideoCapabilities};
async function localQuote(project: ProjectDetails, simulated: boolean) {
 const config = asJsonObject(project.config);
 const script = asJsonObject(project.steps.find(step => step.key === "guion")?.outputs ?? {});
 const audio = project.steps.find(step => step.key === "voz");
 const voice = voiceOptions.parse(resolveAutomaticVoice(config.voz_automatica, audio?.params, script, Boolean(audio?.activeNumber)));
 const model = voice.modelo_openrouter;
 const characters = narrationCharacters(script.bloques ?? asJsonObject(script.short_plan ?? {}).bloques);
 const { budget, rate } = await writeStudio(project.studioId, async db => {
   const budget = await projectBudgetView(db, project.id, simulated);
   if (!model || voice.proveedor !== "openrouter" || !voice.voz_openrouter) return { budget, rate: null };
   if (simulated) return { budget, rate: fixtureVoiceRates.get(model) ?? null };
   return { budget, rate: await speechRate(db, project.studioId, model) };
 });
 const blockers: string[] = [];
 if (!characters) blockers.push("Falta la narración para calcular los caracteres.");
 if (!rate) blockers.push("Falta una voz de OpenRouter con tarifa verificable.");
 if (budget.pending) blockers.push("Hay una compra pendiente de conciliación.");
 if (budget.rehearsal || budget.revision !== spendingSignature(project)) blockers.push("El proyecto no autoriza esta compra.");
 let voiceUsd: string | null = null;
 let totalUsd: string | null = null;
 let feesUsd: string | null = null;
 if (characters && rate) {
   voiceUsd = voiceCost(rate, characters);
   totalUsd = withFee(voiceUsd, spendingPolicy().feeBps);
   feesUsd = decimalUsd(usdMicros(totalUsd) - usdMicros(voiceUsd));
   if (usdMicros(totalUsd) > usdMicros(budget.available)) blockers.push("La voz supera el saldo del proyecto.");
   if (usdMicros(totalUsd) > usdMicros(budget.dailyAvailable)) blockers.push("La voz supera el saldo diario del estudio.");
 }
 const resolution = editorialClipResolution(project);
 const zero = decimalUsd(0n);
 return {
   mode: budget.mode, simulated, checkedAt: new Date().toISOString(), budget,
   resolution, activeResolution: resolution, revision: budget.revision,
   voiceModel: model, voiceId: voice.voz_openrouter, characters, rate, voiceUsd, feesUsd, totalUsd,
   images: [], pendingClips: 0, imagesUsd: zero, clipsUsd: zero, premiumVisualUsd: zero,
   imageWithoutRef: null, imageWithRef: null, imageProvider: null,
   blockers, fits: !blockers.length, canProceed: !blockers.length,
   notice: "Solo voz de OpenRouter para una síntesis completa. La cuota Codex y la operación local se contabilizan aparte.",
 };
}

// GET-only catalogs and private reads: no generation, reservation, job, or project mutation.
export async function editorialTotalQuote(studio:string,pid:string,transport:QuoteTransport=live,resolutionOverride?:ClipResolution){
 const project=await findProject(studio,pid)??notFound();const simulated=providerMode()==="fixture";
 if (spendingMode(project.config) === "local") return localQuote(project, simulated);
 const timeline=await editorialTimeline(project);const config=asJsonObject(project.config);const registry=asJsonObject(config.editorial_scene_frames??{});
 const resolution=resolutionOverride??editorialClipResolution(project);
 const renderProject={...project,steps:project.steps.map(s=>s.key==="assets"?{...s,params:{...asJsonObject(s.params),editorial_clip_resolution:resolution}}:s)};
 const options=imageOptions(asJsonObject(project.steps.find(s=>s.key==="assets")?.params??{}));const blockers:string[]=[];
 const valid=(id:string)=>{const f=sceneFrame.safeParse(registry[id]).data;const scene=timeline.scenes.find(s=>s.id===id);return f&&f.visual===scene?.visual&&f.path&&f.checksum&&f.layout==="single"&&f.captions===false&&["revision","aprobado"].includes(f.estado)?f:null;};
 const images=timeline.scenes.map((s,index)=>{const f=sceneFrame.safeParse(registry[s.id]).data;if(f&&["enviando","incierto"].includes(f.estado))blockers.push(`${s.id}: hay un intento de imagen en curso o incierto; su reserva no se repite.`);const shares=(id:string)=>timeline.scenes.find(p=>p.id===id)!.planned.elenco.some(a=>s.planned.elenco.some(b=>a.personaje===b.personaje));const refs=timeline.scenes.some(p=>p.id!==s.id&&valid(p.id)?.estado==="aprobado"&&shares(p.id))||timeline.scenes.slice(0,index).some(p=>shares(p.id))?1:0;return {id:s.id,refs,pending:!valid(s.id)};});
 const signal=AbortSignal.timeout(18000);
 const [zero,one,video]=simulated&&transport===live?[{quote:{totalUsd:"0.018",provider:"fixture"}},{quote:{totalUsd:"0.018",provider:"fixture"}},{quote:{totalUsd:resolution==="480p"?"0.11":"0.16",model:"fixture",provider:"fixture"},reason:"fixture"}]:await Promise.all([transport.image(studio,options.modelo_openrouter,signal,0),transport.image(studio,options.modelo_openrouter,signal,1),timeline.bases ? {quote:null,reason:"Movimiento local"} : transport.video(studio,signal,resolution)]);
 if(options.resolution!=="1K")blockers.push("La resolución configurada difiere de 1K, que es la cotizada.");
 if(images.some(s=>s.pending&&!s.refs)&&!zero.quote?.totalUsd)blockers.push("Falta precio/capacidad verificable para imágenes sin referencia.");
 if(images.some(s=>s.pending&&s.refs)&&!one.quote?.totalUsd)blockers.push("Falta precio/capacidad verificable para imágenes con referencia de continuidad.");
 if(zero.quote&&one.quote&&zero.quote.provider!==one.quote.provider)blockers.push("No se confirmó el mismo endpoint de imágenes para ambos tipos de entrada.");

 let pendingClips=timeline.scenes.length;
 if (timeline.bases) pendingClips = 0;
 if(!timeline.bases && timeline.scenes.every(s=>valid(s.id)?.estado==="aprobado")){
  const plan=await editorialPlan({project});pendingClips=0;
  for(const shot of plan.shots){const frame=await sharp(await projectBlob({project,signal} as StageContext,shot.frame.path!)).png({compressionLevel:9}).toBuffer();const key=clipOperationKey({project:renderProject,payload:{providerMode:simulated?"fixture":"live"}} as StageContext,plan.direction,shot.motion,frame,shot.prompt);const op=await hybridOperation(project.id,key);if(!op)pendingClips++;else{const receipt=asJsonObject(op.receipt??{});if(op.state==="completed"&&!receipt.checksum)blockers.push(`${shot.id}: operación consumida sin clip recuperable.`);if(op.state!=="completed"&&!asJsonObject(receipt.external??{}).id)blockers.push(`${shot.id}: envío sin ID confirmado; no se reenvía.`);}}
 }
 if(pendingClips&&!video.quote?.totalUsd)blockers.push(video.reason);
 const budget=await writeStudio(studio,db=>projectBudgetView(db,project.id,simulated));const totals=quoteTotals(images,pendingClips,zero.quote?.totalUsd??null,one.quote?.totalUsd??null,video.quote?.totalUsd??null,budget.available,spendingPolicy().feeBps);
 if(budget.pending)blockers.push("Hay una compra pendiente de conciliación.");
 if(totals.totalUsd && usdMicros(totals.totalUsd)>usdMicros(budget.dailyAvailable))blockers.push("El total supera el saldo diario del estudio (UTC).");
 if(totals.totalUsd&&!totals.fits)blockers.push("El total pendiente supera el saldo autorizado. No se recorta el guion ni se cambia el estilo.");
 if (budget.rehearsal || budget.revision !== spendingSignature(project)) blockers.push("El proyecto no autoriza esta compra.");
 const voiceUsd = decimalUsd(0n);
 return {mode: budget.mode, voiceUsd, premiumVisualUsd: totals.totalUsd, imageProvider: zero.quote?.provider ?? one.quote?.provider ?? null, resolution,activeResolution:editorialClipResolution(project),revision:"editorial-budget-grant-v1",checkedAt:new Date().toISOString(),simulated,budget,timeline:timeline.signature,imageModel:options.modelo_openrouter,videoModel:timeline.bases ? null : video.quote?.model??null,imageWithoutRef:zero.quote?.totalUsd??null,imageWithRef:one.quote?.totalUsd??null,clipUnit:timeline.bases ? null : video.quote?.totalUsd??null,images,pendingClips,...totals,canProceed:blockers.length===0&&totals.fits,blockers,notice:"Consulta sin cobro. No incluye reintentos futuros. Generar vuelve a validar tarifa y saldo. Conservar Guion y Voz; generar bases en el orden mostrado."};
}
