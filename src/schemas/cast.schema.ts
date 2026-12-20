import { z } from "zod";
import { referenceUpload, visualReference } from "./visual-reference.schema";
export const castId = z.string().regex(/^P_[a-f0-9]{16}$/);
export const castMember = z.object({ id: castId, nombre: z.string().trim().min(1).max(80), rol: z.string().trim().min(1).max(240), referencia: visualReference }).strict();
export const castSchema = z.array(castMember).max(6).refine((rows) => new Set(rows.map((row) => row.id)).size === rows.length, "Los IDs del elenco deben ser únicos.");
export const castUpload = referenceUpload.extend({ id: castId.optional(), nombre: z.string().trim().min(1).max(80), rol: z.string().trim().min(1).max(240) }).strict();
export const castAssignments = z.array(z.object({ escena: z.string().regex(/^S\d{3}$/), personajes: z.array(castId).max(6).refine((ids) => new Set(ids).size === ids.length) }).strict()).min(1).max(12).refine((rows) => new Set(rows.map((row) => row.escena)).size === rows.length);
export function assignedCharacters(cast: z.output<typeof castSchema>, ids: string[]) {
  if (new Set(ids).size !== ids.length) throw new Error("IDs duplicados en el plano.");
  return ids.map((id) => { const member = cast.find((row) => row.id === id); if (!member) throw new Error("El plano menciona un personaje ajeno al elenco."); return member; });
}
export const castUploads = z.array(castUpload.omit({ id: true })).max(6)
  .refine(rows => rows.reduce((total, row) => total + row.imagen.length, 0) <= 1_800_000, "El elenco completo debe ocupar menos de 1,8 MB. Usá imágenes más livianas.");
export function validateCastAssignments(cast: z.output<typeof castSchema>, assignments: z.output<typeof castAssignments>, scenes: string[]) {
  if (assignments.length !== scenes.length || assignments.some((row, index) => row.escena !== scenes[index])) throw new Error("Falta asignar el elenco de todas las escenas en orden.");
  for (const row of assignments) assignedCharacters(cast, row.personajes);
  if (cast.some(member => !assignments.some(row => row.personajes.includes(member.id)))) throw new Error("El storyboard omitió un personaje del elenco.");
  return assignments;
}

export const castFrameRequest = z.object({ escena: z.string().regex(/^S00[1-6]$/), accion: z.string().trim().min(8).max(2000).optional(), personajes: z.array(castId).min(1).max(6).refine(ids => new Set(ids).size === ids.length).optional() }).strict();
