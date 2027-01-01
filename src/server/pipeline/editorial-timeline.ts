import { requireLocalTiming } from "@/server/domain/narration";
import { spendingMode } from "@/server/domain/production-spending";
import { cartoonBases, cartoonCard } from "./story-style";
import { MIN_STORY_SECONDS, STORY_SECONDS } from "@/constants/story.constant";
import { asJsonObject } from "@/server/domain/json";
import { requireReviewedStory } from "./story-check";
import { z } from "zod";
import { editedEditorialDirection } from "./editorial-direction-edits";
import type { ProjectDetails } from "@/server/repository/project.repository";
import { sourceAudio, visualHash } from "./visual-plan";
import { stepParams, stepOutputs } from "./context";
import { StageFailure } from "@/server/errors/job-errors";
export const sceneFrame=z.object({inicio:z.number().optional(),feeBps:z.number().optional(),id:z.string(),scene:z.string(),visual:z.string(),estado:z.enum(["enviando","incierto","revision","aprobado","rechazado","fallido"]),checksum:z.string().optional(),path:z.string().optional(),layout:z.enum(["single","collage","uncertain"]).optional(),captions:z.boolean().optional(),estimado:z.string(),real:z.string().nullable(),simulado:z.boolean()});
export function assertSingleFrame(frame:z.output<typeof sceneFrame>,visual:string) {
 if(frame.estado!=="aprobado"||frame.visual!==visual||frame.layout!=="single"||frame.captions!==false||!frame.checksum||!frame.path)throw new StageFailure("EDITORIAL_SCENE_FRAME_REQUIRED",`${frame.scene}: revisá y aprobá una imagen vigente de un solo plano, sin collage ni subtítulos incrustados.`);
}
export function sceneWords(words: { indice: number; w: string; s: number; e: number }[], start: number, end: number) {
  const marks = words.filter(word => word.s >= start && word.s < end);
  const first = marks[0];
  if (!first) return { marks };
  const { indice, w, s, e } = first;
  return { marks, gesto: { indice, w, s, e } };
}

export async function editorialTimeline(project:ProjectDetails){
 const config = asJsonObject(project.config);
 if ("caricatura_v1" in config && !cartoonBases(config)) {
   throw new StageFailure("EDITORIAL_MODE", "La producción local no admite generación de ilustraciones premium.");
 }
 const audio=await sourceAudio(project);const direction=editedEditorialDirection(stepOutputs(project,"guion").direccion_automatica,stepParams(project,"guion").direccion_escenas);
 if(!audio.bloques.length||audio.duracion<=0||audio.duracion>60)throw new StageFailure("EDITORIAL_DURATION","Falta voz guardada con tiempos válidos de hasta 60 s.");
 requireReviewedStory(project, audio.bloques);
 if (spendingMode(project.config) === "local") requireLocalTiming(audio);
 else if (asJsonObject(project.config).guion_verificable && (audio.duracion < MIN_STORY_SECONDS || audio.duracion > STORY_SECONDS || (audio.bloques[0].t_out ?? Infinity) > 2)) {
   throw new StageFailure("EDITORIAL_DURATION", "El gancho debe terminar en 2 s y la narración durar entre 35 y 45 s.");
 }
 const indexed = audio.palabras.map((mark, indice) => ({ ...mark, indice }));
 const bases = cartoonBases(project.config);
 if (bases && (direction.escenas.length !== bases || audio.bloques.length !== bases)) {
   throw new StageFailure("CARTOON_SCENES_INVALID", "Las bases deben coincidir con los bloques de voz.");
 }
 const scenes=audio.bloques.map((block,index)=>{
  const planned=direction.escenas.find(s=>s.id===block.id.replace(/^B/,"S"));
  const start=index===0?0:block.t_in;const end=index+1===audio.bloques.length?audio.duracion:audio.bloques[index+1].t_in;
  if(!planned||start==null||end==null||end<=start)throw new StageFailure("EDITORIAL_TIMING_REQUIRED",`${block.id}: falta dirección o tiempo real del parlamento.`);
  const { marks, gesto } = sceneWords(indexed, start, end);
  const characters=direction.personajes.filter(p=>planned.elenco.some(actor=>actor.personaje===p.id));
  const visual=visualHash({version:2,planned,characters,...(bases && { ficha: cartoonCard })});
  return {id:planned.id,bloque:block.id,t_in:start,t_out:end,texto:block.texto,planned,characters,visual,marks,
   gesto,
   cues:{action_start:Math.max(0,((marks[0]?.s??start)-start)/(end-start)*5),action_end:Math.min(5,((marks.at(-1)?.e??end)-start)/(end-start)*5)}};
 });
 for(let i=1;i<scenes.length;i++)if(Math.abs(scenes[i].t_in-scenes[i-1].t_out)>.002)throw new StageFailure("EDITORIAL_TIMING_REQUIRED","La voz contiene un hueco o solapamiento no resuelto.");
 return {audio,direction,scenes,bases,marksOrigin:audio.estimadas===false?"provider":audio.estimadas===true?"estimated":"unknown",signature:visualHash({version:2,duration:audio.duracion,scenes:scenes.map(s=>({id:s.id,block:s.bloque,start:s.t_in,end:s.t_out,marks:s.marks.map(({ w, s, e }) => ({ w, s, e })),visual:s.visual}))})};
}
