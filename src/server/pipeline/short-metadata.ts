import { z } from "zod";
import { shortPlanSchema } from "@/schemas/short.schema";
import { shortProfile } from "@/server/domain/short";
import { asJsonObject } from "@/server/domain/json";
import { StageFailure } from "@/server/errors/job-errors";
import type { StageContext } from "./context";
// Recover missing editorial metadata in memory; never rewrite the approved narration or its historical version.
export function normalizeShortMetadata(context: StageContext) {
  const profile = shortProfile(context.project.config); if (!profile) return;
  const step = context.project.steps.find(row => row.key === "guion"); if (!step) return;
  const outputs = asJsonObject(step.outputs); const prior = outputs.short_plan && typeof outputs.short_plan === "object" && !Array.isArray(outputs.short_plan) ? asJsonObject(outputs.short_plan) : {};
  const blockSchema = z.array(z.object({ id: z.string().optional(), texto: z.string().min(1), direccion: z.string().optional(), camara: z.enum(["acercar", "alejar", "panorama"]).optional() }));
  const source = [outputs.bloques, prior.bloques, asJsonObject(step.params).bloques].map(value => blockSchema.safeParse(value)).find(value => value.success && value.data.length === profile.duration / 5) ?? blockSchema.safeParse(null);
  if (!source.success || source.data.length !== profile.duration / 5) throw new StageFailure("SHORT_SCENES_INVALID", "No hay bloques de narración válidos para montar. La vista previa de Elenco funciona por separado, sin guion.");
  const priorBlocks = z.array(z.object({ direccion: z.string().optional(), camara: z.enum(["acercar", "alejar", "panorama"]).optional() })).safeParse(prior.bloques).data;
  const blocks = source.data.map((block, index) => ({ ...block, id: block.id ?? `B${String(index + 1).padStart(3, "0")}`, direccion: block.direccion ?? priorBlocks?.[index]?.direccion ?? "Respetar el elenco y la acción de esta escena.", camara: block.camara ?? priorBlocks?.[index]?.camara ?? "acercar" }));
  if (new Set(blocks.map(block => block.id)).size !== blocks.length) throw new StageFailure("SHORT_SCENES_INVALID", "Los bloques de narración tienen IDs duplicados.");
  const plan = shortPlanSchema.parse({ ...prior, bloques: blocks,
    investigacion: prior.investigacion ?? { resumen: "Narración existente conservada sin volver a investigar.", fuentes: [], avisos: ["Metadatos de investigación no disponibles; no se inventaron fuentes."], simulada: false },
    publicacion: prior.publicacion ?? { titulo: context.project.name.slice(0, 100), descripcion: "", hashtags: [] },
    musica: prior.musica ?? { bpm: 96, notas: [48, 55, 60, 64], caracter: "Instrumental suave" } });
  step.outputs = { ...outputs, bloques: JSON.parse(JSON.stringify(blocks)), short_plan: asJsonObject(plan) };
}
