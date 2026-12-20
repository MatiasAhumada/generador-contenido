import { clipResolution } from "@/server/providers/openrouter-video";
import { asJsonObject } from "./json";
export function editorialClipResolution(project:{steps:{key:string;params:unknown}[]}){
 return clipResolution.parse(asJsonObject(project.steps.find(s=>s.key==="assets")?.params??{}).editorial_clip_resolution??"720p");
}
