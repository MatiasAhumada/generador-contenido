import { z } from "zod";
import { automaticShortProviderResponse } from "./automatic-short.schema";

const production = z.strictObject({
  version: z.literal(1),
  genero: z.string().trim().min(1).max(80),
  criterios_revision: z.array(z.string().trim().min(1).max(300)).min(1).max(8),
  recursos: z.array(z.strictObject({
    accion: z.enum(["narrar", "componer"]),
    escena: z.string().regex(/^S\d{3}$/),
  })).min(4).max(24),
});

export const productionProposal = automaticShortProviderResponse.extend({ produccion: production });

export const productionPlan = productionProposal.extend({
  idea: z.string().trim().min(1).max(4000),
}).refine(({ guion, direccion, produccion }) => {
  const scenes = direccion.escenas;
  if (guion.bloques.length !== scenes.length || produccion.recursos.length !== scenes.length * 2) return false;
  return scenes.every(({ id }, index) => {
    const block = guion.bloques[index];
    const actions = produccion.recursos.filter(resource => resource.escena === id);
    return block.id === "B" + id.slice(1) && block.texto.trim().length > 0 && block.texto.length <= 4000
      && actions.some(resource => resource.accion === "narrar")
      && actions.some(resource => resource.accion === "componer");
  });
}, "SHORT_PLAN_INVALID");
