import { z } from "zod";
import { findProject } from "@/server/repository/project.repository";
import { sourceAudio } from "@/server/pipeline/visual-plan";
import { projectFileUrl } from "@/server/domain/project-view";
import { asJsonObject } from "@/server/domain/json";
import { notFound } from "@/server/http/route";
import { ApiError } from "@/server/errors/api-error";
import { planRehearsal, type RehearsalInput } from "@/lib/short-rehearsal";
import { getPrisma } from "@/lib/prisma";

export const rehearsalConfig = z.object({
 version:z.literal(1), source:z.string(), sourceFingerprint:z.string(), sourceCommitted:z.number().nonnegative(),
 assets:z.array(z.object({id:z.string(),path:z.string(),checksum:z.string(),sourceChecksum:z.string()})),
 shots:z.array(z.object({id:z.string(),word:z.number().int().nonnegative(),edge:z.enum(["start","end"]).optional(),action:z.string(),reaction:z.string(),layers:z.array(z.string()),motion:z.string(),view:z.enum(["phone","two","client","merchant","scan","bag","correct","payment","delivery","laugh"]),paidVideo:z.boolean().optional()})),
 continuity:z.object({character:z.string(),wardrobe:z.string(),props:z.array(z.string())}),endingAction:z.string(),
});

/** Read-only entry point: no jobs, quotes, provider calls or render side effects. */
export async function viewShortRehearsal(studio:string,pid:string) {
 const project=await findProject(studio,pid)??notFound();
 const parsed=rehearsalConfig.safeParse(asJsonObject(project.config).short_rehearsal);
 if(!parsed.success)throw new ApiError(409,"REHEARSAL_REQUIRED","No hay un ensayo preparado en esta tarjeta.");
 const config=parsed.data;const audio=await sourceAudio(project);
 const registered=await getPrisma().projectArtifact.findMany({where:{projectId:project.id},include:{artifact:{select:{checksum:true}}}});
 for(const asset of config.assets)if(!registered.some(file=>file.path===asset.path&&file.artifact.checksum===asset.checksum))throw new ApiError(409,"REHEARSAL_ASSET_CHANGED","Una capa del ensayo cambió; prepará otra copia desde los materiales originales.");
 const input:RehearsalInput={duration:audio.duracion,marks:audio.palabras,marksOrigin:audio.estimadas===false?"provider":audio.estimadas===true?"estimated":"unknown",shots:config.shots,assets:config.assets,continuity:config.continuity,endingAction:config.endingAction};
 let plan:ReturnType<typeof planRehearsal>;
 try{plan=planRehearsal(input);}catch(error){throw new ApiError(409,"REHEARSAL_INVALID",error instanceof Error?error.message:"Ensayo inválido.");}
 return {version:1 as const,source:config.source,sourceFingerprint:config.sourceFingerprint,voice:"George · Eleven Turbo · audio guardado",audio:projectFileUrl(pid,audio.pista),duration:plan.duration,marks:plan.subtitles,shots:plan.shots.map((shot,index)=>({...shot,view:config.shots[index].view})),assets:config.assets.map(asset=>({...asset,url:projectFileUrl(pid,asset.path)})),continuity:plan.continuity,cost:{additional:0,committedOriginal:config.sourceCommitted,limit:1.5,futureIllustrative:.22124},notice:"Ensayo de capas en la app · exportación local sin generación paga. El audio original conserva sus pausas; cada una tiene una acción asignada."};
}
