import { z } from "zod";
import type { ProjectDetails } from "@/server/repository/project.repository";
import { shortProfile } from "@/server/domain/short";
import { asJsonObject } from "@/server/domain/json";
import { canonicalJson, type SignedObject } from "@/server/domain/legacy-json";
import type { VerticalStep } from "@/server/domain/job";
import { directionNarration } from "./cast";
import { pipelineSignatures } from "@/server/domain/pipeline";
import { signedProjectSteps } from "@/server/domain/project-view";
import { automaticShort } from "./automatic-short";

export function reusableShortStages(project: ProjectDetails, requested: VerticalStep[], mode: string, params: Map<string, { params: SignedObject }>, preset?: string) {
  const keep = new Set<VerticalStep>(); const profile = shortProfile(project.config);
  if (!profile || !requested.some(step => ["voz", "revision_audio", "assets", "callouts", "render"].includes(step)) || (mode === "todo" && requested.includes("guion"))) return keep;
  const script = project.steps.find(step => step.key === "guion"); if (!script?.activeNumber) return keep;
  const signed=signedProjectSteps(project.steps);
  const active=script.versions.find(v=>v.number===script.activeNumber);
  const graph=pipelineSignatures(signed);
  if(requested.some(s=>s==="voz"||s==="revision_audio") && (!active || graph.status("ingesta")!=="listo" || graph.status("brief")!=="listo" || (script.ownSignature && script.ownSignature!==graph.step("guion",false))))return keep;
  let blocks: { id: string; texto: string }[];
  try { blocks = directionNarration({ project }); } catch { return keep; }
  if ((!automaticShort(project.config) && blocks.length !== profile.duration / 5) || new Set(blocks.map(block => block.id)).size !== blocks.length || blocks.some(block => !block.texto.trim())) return keep;
  for (const step of ["ingesta", "brief", "guion"] as const) keep.add(step);
  const voice = project.steps.find(step => step.key === "voz"); const version = voice?.versions.find(row => row.number === voice.activeNumber);
  if (!voice?.activeNumber || !version || preset || canonicalJson(params.get("voz")?.params ?? {}) !== canonicalJson(asJsonObject(version.params))) return keep;
  const normalized = (text: string) => text.replace(/\s+/g, " ").trim();
  const matches = (raw: unknown) => {
    const audio = z.object({ duracion: z.number().positive().max(automaticShort(project.config) ? 7200 : profile.duration + .001), pista: z.string().min(1), palabras: z.array(z.unknown()).min(1), bloques: z.array(z.object({ id: z.string(), texto: z.string() })) }).safeParse(raw);
    return audio.success && audio.data.bloques.length === blocks.length && blocks.every((block, index) => block.id === audio.data.bloques[index].id && normalized(block.texto) === normalized(audio.data.bloques[index].texto));
  };
  if (matches(voice.outputs)) {
    keep.add("voz"); const review = project.steps.find(step => step.key === "revision_audio");
    if (review?.activeNumber && matches(review.outputs)) keep.add("revision_audio");
  }
  return keep;
}
