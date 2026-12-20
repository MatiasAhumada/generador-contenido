import { productionPlan } from "@/schemas/production-plan.schema";
import { StageFailure } from "@/server/errors/job-errors";

export function compileProduction(raw: unknown) {
  const parsed = productionPlan.safeParse(raw);
  if (!parsed.success) throw new StageFailure("SHORT_PLAN_INVALID", "Revisá la versión, las escenas y los recursos del plan de producción.");
  const plan = parsed.data;
  const blocks: typeof plan.guion.bloques = [];
  const scenes: typeof plan.direccion.escenas = [];
  // The server owns timeline order. Actions only select validated in-memory data.
  for (const [index, scene] of plan.direccion.escenas.entries()) {
    for (const resource of plan.produccion.recursos) {
      if (resource.escena !== scene.id) continue;
      switch (resource.accion) {
        case "narrar": blocks.push(plan.guion.bloques[index]); break;
        case "componer": scenes.push(scene); break;
      }
    }
  }
  return { plan, blocks, scenes };
}

export function readProduction(outputs: Record<string, unknown>) {
  if (!Object.hasOwn(outputs, "produccion")) return null;
  return compileProduction({
    idea: outputs.idea, produccion: outputs.produccion, guion: outputs.short_plan,
    direccion: outputs.direccion_automatica, voz_principal: outputs.voz_principal,
  });
}
