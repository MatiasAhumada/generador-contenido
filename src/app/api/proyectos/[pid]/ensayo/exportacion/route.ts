import { studioRoute } from "@/server/http/route";
import { slugSchema } from "@/server/domain/project-input";
import { jsonResponse } from "@/utils/handlers/apiError.handler";
import { startRehearsalExport,viewRehearsalExport } from "@/server/services/rehearsal-export.service";
type Context={params:Promise<{pid:string}>};
export function GET(request:Request,context:Context){return studioRoute(request,false,async studio=>jsonResponse(await viewRehearsalExport(studio,slugSchema.parse((await context.params).pid))));}
export function POST(request:Request,context:Context){return studioRoute(request,true,async studio=>jsonResponse(await startRehearsalExport(studio,slugSchema.parse((await context.params).pid))));}
