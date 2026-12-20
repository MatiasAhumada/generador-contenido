import { asJsonObject } from "./json";
// Gender comes only from explicit direction metadata, never names or occupations.
export function resolveAutomaticVoice(saved:unknown,params:unknown,script:unknown,hasAudio=false){
 const base=asJsonObject(saved??{});const edits=asJsonObject(params??{});const result={...base,...edits};
 if(result.proveedor!=="openrouter"||edits.modo==="manual"||base.modo==="manual"||hasAudio)return result;
 const principal=asJsonObject(asJsonObject(script??{}).voz_principal??{});
 if(principal.genero==="mujer")result.voz_openrouter="sarah";
 else if(principal.genero==="varon")result.voz_openrouter="george";
 return result;
}
