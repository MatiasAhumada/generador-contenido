import { z } from "zod";
import { motionPlan } from "@/schemas/motion.schema";
import { asJsonObject } from "@/server/domain/json";
import { canonicalJson, snapshot, restoreSnapshot } from "@/server/domain/legacy-json";
import { notFound } from "@/server/http/route";
import { assertProjectIdle } from "@/server/repository/job.repository";
import { findProject, saveProjectFields, saveStepFields, touchProject } from "@/server/repository/project.repository";
import { writeStudio } from "@/server/repository/studio.repository";

export const motionEdit = z.object({ modo: z.enum(["hibrido", "capas", "ilustraciones"]), plan: motionPlan.optional() }).refine((edit) => edit.modo !== "capas" || Boolean(edit.plan), "El modo 2D manual necesita un plan.");
export async function saveMotionPlan(studio: string, pid: string, input: unknown) {
  const edit = motionEdit.parse(input);
  return writeStudio(studio, async (database) => {
    const project = await findProject(studio, pid, database) ?? notFound();
    await assertProjectIdle(database, project.id);
    let changed = false;
    const originalMode = asJsonObject(project.steps.find((step) => step.key === "assets")?.params ?? {}).modo_visual;
    for (const key of ["assets", "callouts"] as const) {
      const state = project.steps.find((step) => step.key === key) ?? notFound();
      const before = restoreSnapshot(asJsonObject(state.params), state.paramsExact);
      let patch: object = {};
      if (edit.plan) patch = { plan_movimiento: edit.plan };
      if (key === "assets") patch = { modo_visual: edit.modo };
      const next = { ...before, ...patch };
      if (key === "callouts" && edit.modo === "hibrido" && originalMode !== "hibrido" && !edit.plan) delete next.plan_movimiento;
      if (canonicalJson(before) === canonicalJson(next)) continue;
      const stored = snapshot(next);
      await saveStepFields(database, state.id, { params: stored.json, paramsExact: stored.exact });
      changed = true;
    }
    if (edit.modo === "hibrido" && !asJsonObject(project.config).hibrido_iniciado) {
      await saveProjectFields(database, project.id, { config: { ...asJsonObject(project.config), hibrido_iniciado: true } }); changed = true;
    }
    if (changed) await touchProject(database, project.id);
    return { cambiado: changed };
  });
}
