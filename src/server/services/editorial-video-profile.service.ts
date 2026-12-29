import { clipResolution } from "@/server/providers/openrouter-video";
import { editorialTotalQuote } from "./editorial-total-quote.service";
import { editStep } from "./project.service";
import { ApiError } from "@/server/errors/api-error";
export async function applyEditorialVideoProfile(studio:string,pid:string,raw:unknown){
 const resolution=clipResolution.parse(raw);
 const quote=await editorialTotalQuote(studio,pid,undefined,resolution);
 if(quote.mode !== "premium") throw new ApiError(409,"EDITORIAL_MODE","El perfil de video requiere modalidad premium.");
 if(!quote.canProceed)throw new ApiError(409,"EDITORIAL_PROFILE_BLOCKED",quote.blockers.join(" ")||"El perfil no entra en el saldo acumulado.");
 await editStep(studio,pid,"assets",{params:{editorial_clip_resolution:resolution}});
 return {...quote,activeResolution:resolution};
}
