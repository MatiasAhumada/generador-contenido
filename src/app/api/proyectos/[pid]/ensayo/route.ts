import { studioRoute } from "@/server/http/route";
import { slugSchema } from "@/server/domain/project-input";
import { jsonResponse } from "@/utils/handlers/apiError.handler";
import { viewShortRehearsal } from "@/server/services/short-rehearsal.service";
export function GET(request:Request,context:{params:Promise<{pid:string}>}){
 return studioRoute(request,false,async studio=>jsonResponse(await viewShortRehearsal(studio,slugSchema.parse((await context.params).pid))));
}
