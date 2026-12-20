import { z } from "zod";
import { cartoonCharacter, automaticShortResponse, automaticShortResponseInput } from "@/schemas/automatic-short.schema";
import { StageFailure } from "@/server/errors/job-errors";

const gap = 0.08;
function rejected(error:z.ZodError) {
 const first=error.issues[0];const index=first?.path.indexOf("escenas")??-1;const number=index>=0?first.path[index+1]:undefined;
 const scene=typeof number==="number"?`S${String(number+1).padStart(3,"0")}`:"dirección";
 const path=first?.path.filter(part=>typeof part==="number"||/^(voz_principal|genero|guion|direccion|escenas|personajes|elenco|personaje|id|camara|foco|movimiento|ritmo|utileria|cambio|fin_s|inicio_s|intensidad|anticipacion_s|accion_s|reaccion_s|cierre_s)$/.test(String(part))).join(".")||"estructura";
 const rule=first?.code==="custom"&&/^[A-Z_]{3,60}$/.test(first.message)?first.message:first?.code??"INVALID";
 return new StageFailure("SHORT_DIRECTION_INVALID",`Dirección: ${scene}, ${path}, regla ${rule}. Corregí solo la dirección de ese plano; se conserva la versión anterior.`,{cause:error});
}

const rounded = (value: number) => Number(value.toFixed(3));

// Resolve only lexical identity evidence. Never infer identities from order, roles or an ID offset.
export function resolveCharacterReferences(raw: unknown) {
 const shape=z.object({direccion:z.object({personajes:z.array(cartoonCharacter),escenas:z.array(z.object({elenco:z.array(z.object({personaje:z.string()}).loose()),direccion:z.object({camara:z.object({foco:z.string()}).loose()}).loose()}).loose())}).loose()}).loose().safeParse(raw);
 if(!shape.success)return {raw,adjustments:[] as string[]};
 const copy=structuredClone(raw) as typeof shape.data;const ids=new Set(copy.direccion.personajes.map(p=>p.id));const names=new Map<string,string[]>();
 const key=(s:string)=>s.normalize("NFC").trim().replace(/\s+/g," ").toLocaleLowerCase("es");
 for(const person of copy.direccion.personajes){const name=key(person.nombre);names.set(name,[...(names.get(name)??[]),person.id]);}
 const adjustments:string[]=[];const issues:z.core.$ZodIssue[]=[];
 function resolve(ref:string,path:(string|number)[]) {
   if(ids.has(ref)||ref==="elenco"||ref==="objeto")return ref;
   // A missing canonical ID is not evidence of a correspondence with another ID.
   if(/^P\d{3}$/.test(ref))return ref;
   const numeric=ref.trim().match(/^p(\d{1,3})$/i);const canonical=numeric?`P${numeric[1].padStart(3,"0")}`:null;
   const candidates=[...new Set([...(canonical&&ids.has(canonical)?[canonical]:[]),...(names.get(key(ref))??[])])];
   if(candidates.length===1){adjustments.push(`${path.join(".")}: referencia exacta normalizada a ${candidates[0]}`);return candidates[0];}
   if(candidates.length!==1)issues.push({code:"custom",path,message:candidates.length>1?"CHARACTER_ALIAS_AMBIGUOUS":"CHARACTER_ALIAS_UNKNOWN"});
   return ref;
 }
 copy.direccion.escenas.forEach((scene,i)=>{scene.elenco.forEach((actor,j)=>{actor.personaje=resolve(actor.personaje,["direccion","escenas",i,"elenco",j,"personaje"]);});scene.direccion.camara.foco=resolve(scene.direccion.camara.foco,["direccion","escenas",i,"direccion","camara","foco"]);});
 if(issues.length)throw rejected(new z.ZodError(issues));
 return {raw:copy,adjustments};
}

export function normalizeAutomaticDirection(raw: unknown) {
  const valid = automaticShortResponse.safeParse(raw);
  if (valid.success) return { response: valid.data, adjustments: [] as string[] };
  const resolved=resolveCharacterReferences(raw);
  const input = automaticShortResponseInput.safeParse(resolved.raw);
  if (!input.success) {
    throw rejected(input.error);
  }
  const response = structuredClone(input.data);
  const adjustments: string[] = [...resolved.adjustments];
  for (const scene of response.direccion.escenas) {
    const { ritmo, camara } = scene.direccion;
    const original = { ...ritmo };
    ritmo.accion_s = rounded(Math.max(ritmo.accion_s, ritmo.anticipacion_s + gap));
    ritmo.reaccion_s = rounded(Math.max(ritmo.reaccion_s, ritmo.accion_s + gap));
    ritmo.cierre_s = rounded(Math.max(ritmo.cierre_s, ritmo.reaccion_s + gap));
    if (JSON.stringify(ritmo) !== JSON.stringify(original)) adjustments.push(`${scene.id}: orden de actuación ajustado dentro del plano`);

    const before = { ...camara };
    if (camara.fin_s <= camara.inicio_s) camara.fin_s = rounded(Math.min(5, camara.inicio_s + 0.2));
    if (camara.movimiento === "fija") camara.intensidad = 0;
    else if (camara.intensidad === 0) camara.movimiento = "fija";
    const cast = scene.elenco;
    const hasObject = scene.direccion.utileria !== "ninguna" || cast.some(actor => actor.movil);
    if (camara.foco === "elenco" && !cast.length && hasObject) camara.foco = "objeto";
    else if (camara.foco === "objeto" && !hasObject && cast.length) camara.foco = "elenco";
    else if (camara.foco.startsWith("P") && !cast.some(actor => actor.personaje === camara.foco)) {
      if (cast.length) camara.foco = "elenco";
      else if (hasObject) camara.foco = "objeto";
    }
    const canPan = cast.length === 1 && cast[0].personaje === camara.foco && cast[0].lado !== "centro";
    if (camara.movimiento === "panear" && !canPan) {
      camara.movimiento = "fija";
      camara.intensidad = 0;
    }
    if (JSON.stringify(camara) !== JSON.stringify(before)) adjustments.push(`${scene.id}: cámara ajustada a un foco y movimiento disponibles`);
  }
  const normalized = automaticShortResponse.safeParse(response);
  if (!normalized.success) {
    throw rejected(normalized.error);
  }
  return { response: normalized.data, adjustments };
}
