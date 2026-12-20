import { z } from "zod";
import { clipResolution } from "@/server/providers/openrouter-video";
import { applyEditorialVideoProfile } from "@/server/services/editorial-video-profile.service";
import { studioRoute,jsonBody } from "@/server/http/route";
import { slugSchema } from "@/server/domain/project-input";
import { editorialTotalQuote } from "@/server/services/editorial-total-quote.service";
import { jsonResponse } from "@/utils/handlers/apiError.handler";
import { StageFailure } from "@/server/errors/job-errors";
import { ApiError } from "@/server/errors/api-error";
type Context=RouteContext<"/api/proyectos/[pid]/editorial/cotizacion">;
export function GET(request:Request,context:Context){return studioRoute(request,false,async studio=>{try{
 const resolution=clipResolution.optional().parse(new URL(request.url).searchParams.get("resolucion")??undefined);
 return jsonResponse(await editorialTotalQuote(studio,slugSchema.parse((await context.params).pid),undefined,resolution));
}catch(e){if(e instanceof StageFailure)throw new ApiError(409,e.code,e.message);throw e;}});}
export function PUT(request:Request,context:Context){return studioRoute(request,true,async studio=>{
 const input=await jsonBody(request,z.object({resolucion:clipResolution}).strict());try{return jsonResponse(await applyEditorialVideoProfile(studio,slugSchema.parse((await context.params).pid),input.resolucion));}catch(e){if(e instanceof StageFailure)throw new ApiError(409,e.code,e.message);throw e;}
});}
