import { StageFailure } from "@/server/errors/job-errors";
import { ApiError } from "@/server/errors/api-error";
import { z } from "zod";
import { studioRoute,jsonBody } from "@/server/http/route";
import { slugSchema } from "@/server/domain/project-input";
import { sceneFramesView,actSceneFrame } from "@/server/services/editorial-scene-frames.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";
async function mapped<T>(work:()=>Promise<T>){try{return await work();}catch(e){if(e instanceof StageFailure)throw new ApiError(409,e.code,e.message);throw e;}}
export function GET(request:Request,context:RouteContext<"/api/proyectos/[pid]/editorial/escenas">){return studioRoute(request,false,async studio=>jsonResponse(await mapped(async()=>sceneFramesView(studio,slugSchema.parse((await context.params).pid)))));}
export function POST(request:Request,context:RouteContext<"/api/proyectos/[pid]/editorial/escenas">){return studioRoute(request,true,async studio=>{const input=await jsonBody(request,z.object({scene:z.string().regex(/^S\d{3}$/),action:z.enum(["cotizar","generar","revisar","aprobar"]),token:z.string().optional()}));return jsonResponse(await mapped(async()=>actSceneFrame(studio,slugSchema.parse((await context.params).pid),input.scene,input.action,input.token)));});}
