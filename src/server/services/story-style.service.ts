import { z } from "zod";
import { storyStyle, clipPolicy } from "@/schemas/story-style.schema";
import { storyStyleOf } from "@/server/pipeline/story-style";
import { asJsonObject } from "@/server/domain/json";
import { snapshot } from "@/server/domain/legacy-json";
import { notFound } from "@/server/http/route";
import { findProject, saveProjectFields, saveStepFields, touchProject } from "@/server/repository/project.repository";
import { assertProjectIdle } from "@/server/repository/job.repository";
import { writeStudio } from "@/server/repository/studio.repository";
export const storyStyleEdit = z.object({ preset_narrativo: storyStyle.optional(), clips: clipPolicy.optional() }).strict().refine(input => input.preset_narrativo !== undefined || input.clips !== undefined);
export async function readStoryStyle(studio: string, pid: string) {
  const project = await findProject(studio, pid) ?? notFound(); const params = asJsonObject(project.steps.find(step => step.key === "assets")?.params ?? {});
  return { preset_narrativo: storyStyleOf(project.config), clips: clipPolicy.safeParse(params.clips_politica).data ?? "auto" };
}
export async function saveStoryStyle(studio: string, pid: string, raw: unknown) {
  const input = storyStyleEdit.parse(raw);
  return writeStudio(studio, async db => {
    const project = await findProject(studio, pid, db) ?? notFound(); await assertProjectIdle(db, project.id);
    const state = project.steps.find(step => step.key === "assets") ?? notFound(); const config = asJsonObject(project.config); const params = asJsonObject(state.params);
    if (input.preset_narrativo !== undefined) { config.preset_narrativo = input.preset_narrativo; params.preset_narrativo = input.preset_narrativo; }
    if (input.clips !== undefined) params.clips_politica = input.clips;
    const saved = snapshot(params); await saveStepFields(db, state.id, { params: saved.json, paramsExact: saved.exact });
    await saveProjectFields(db, project.id, { config }); await touchProject(db, project.id);
    return { preset_narrativo: storyStyleOf(config), clips: clipPolicy.safeParse(params.clips_politica).data ?? "auto" };
  });
}
