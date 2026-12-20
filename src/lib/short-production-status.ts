import type { ShortSummary } from "@/interfaces/short.interface";
export function partialShortLabel(short:Pick<ShortSummary,"video"|"trabajo">){
 return short.trabajo?.estado_interno==="succeeded"&&short.video.estado==="pendiente"?"Etapa lista · video pendiente":null;
}
