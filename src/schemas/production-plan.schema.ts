import { z } from "zod";
import { automaticShortProviderResponse } from "./automatic-short.schema";
import { animationStyles, localDuration } from "@/constants/animation.constant";
import { MIN_STORY_SECONDS, STORY_SECONDS } from "@/constants/story.constant";
import { shortDuration, shortStyle } from "./short.schema";

const editorialText = z.string().trim().min(1).regex(/^[\p{L}\p{M}\p{N} .,¿?¡!'"«»“”():–—-]+$/u)
  .refine(text => !/(?:\w+\s*\(|\b(?:javascript|data|file):|(?:^|\s)\S+\.\w{2,}\b)/iu.test(text));

const common = z.strictObject({
  genero: z.string().trim().min(1).max(80),
  criterios_revision: z.array(z.string().trim().min(1).max(300)).min(1).max(8),
  recursos: z.array(z.strictObject({
    accion: z.enum(["narrar", "componer"]),
    escena: z.string().regex(/^S\d{3}$/),
  })).min(4).max(24),
});

const historical = common.extend({ version: z.literal(1) });
const current = common.extend({
  genero: editorialText.max(80),
  criterios_revision: z.array(editorialText.max(300)).min(1).max(8),
});
const premium = current.extend({
  version: z.literal(2),
  modalidad: z.literal("premium"),
  estilo: shortStyle,
  duracion_s: z.union([shortDuration, z.number().min(MIN_STORY_SECONDS).max(STORY_SECONDS)]),
  capacidades: z.strictObject({ voz: z.literal("openrouter"), visual: z.literal("editorial") }),
});
export const localSeconds = z.number().min(localDuration.min).max(localDuration.max);
const local = current.extend({
  version: z.literal(2),
  modalidad: z.literal("local"),
  estilo: z.enum(animationStyles),
  duracion_s: localSeconds,
  capacidades: z.strictObject({ voz: z.literal("openrouter"), visual: z.literal("local") }),
});

export const productionMode = z.discriminatedUnion("modalidad", [local, premium]);
export const productionProposal = automaticShortProviderResponse.extend({ produccion: productionMode });
const storedProposal = productionProposal.extend({ produccion: z.union([historical, productionMode]) });

export const productionPlan = storedProposal.extend({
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
