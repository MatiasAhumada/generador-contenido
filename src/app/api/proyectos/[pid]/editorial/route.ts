import { StageFailure } from "@/server/errors/job-errors";
import { ApiError } from "@/server/errors/api-error";
import { z } from "zod";
import { studioRoute, jsonBody } from "@/server/http/route";
import { slugSchema } from "@/server/domain/project-input";
import { jsonResponse } from "@/utils/handlers/apiError.handler";
import { actEditorialFrame, viewEditorialFrame } from "@/server/services/editorial-frame.service";
async function revised(response: Promise<Response>) {const value=await response;value.headers.set("X-Short-Studio-Revision","editorial-timeline-v2");return value;}
async function mapped<T>(work:()=>Promise<T>){try{return await work();}catch(e){if(e instanceof StageFailure)throw new ApiError(409,e.code,e.message);throw e;}}
export function GET(request: Request, context: RouteContext<"/api/proyectos/[pid]/editorial">) { return revised(studioRoute(request,false,async studio => jsonResponse(await viewEditorialFrame(studio,slugSchema.parse((await context.params).pid))))); }
export function POST(request: Request, context: RouteContext<"/api/proyectos/[pid]/editorial">) { return revised(studioRoute(request,true,async studio => { const input=await jsonBody(request,z.object({accion:z.enum(["generar","aprobar","animar","recuperar","confirmar"]),id:z.string().optional()})); return jsonResponse(await mapped(async()=>actEditorialFrame(studio,slugSchema.parse((await context.params).pid),input.accion,input.id))); })); }
