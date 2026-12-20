import { z } from "zod";
import { cartoonDirection } from "@/schemas/automatic-short.schema";
export const editorialDirectionEdits=z.record(z.string().regex(/^S\d{3}$/),z.object({objeto:z.string().trim().min(1).max(60),accion:z.string().trim().min(1).max(400),reaccion:z.string().trim().min(1).max(300)}).strict());
export function editedEditorialDirection(raw:unknown,edits:unknown){const direction=cartoonDirection.parse(raw);const patches=editorialDirectionEdits.parse(edits??{});for(const id of Object.keys(patches))if(!direction.escenas.some(s=>s.id===id))throw new Error("El plano editado no existe en el guion actual.");return cartoonDirection.parse({...direction,escenas:direction.escenas.map(s=>({...s,...patches[s.id]}))});}
