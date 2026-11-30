import { z } from "zod";
import type { StageResult } from "@/server/domain/job";
import { asJsonObject } from "@/server/domain/json";
import { pipelineSignatures } from "@/server/domain/pipeline";
import { signedProjectSteps } from "@/server/domain/project-view";
import { cards, directions, visualProposal } from "@/server/domain/visual";
import { StageFailure } from "@/server/errors/job-errors";
import { codexJson } from "@/server/providers/codex";
import { stepParams, type StageContext } from "./context";
import { loadScenes, planScenes } from "./visual-plan";

export async function proposeVisual(context: StageContext): Promise<StageResult> {
  const kind = visualProposal.parse(context.payload.visual?.tipo);
  const current = await loadScenes(context.project);
  if (kind === "conservacion") {
    const graph = pipelineSignatures(signedProjectSteps(context.project.steps));
    const stale = new Set(graph.staleUnits("assets").map((id) => id.replace(/^escena:/, "")));
    const keep = current.filter((item) => !stale.has(item.id) && (item.imagen || item.cartela)).map((item) => item.id);
    const redo = current.filter((item) => !keep.includes(item.id)).map((item) => item.id);
    return { outputs: { plan: { conservar: keep, rehacer: redo, pasos: { assets: { conservar: keep, rehacer: redo } } } }, files: [], size: current.length };
  }
  const scenes = current.length ? current : await planScenes(context.project, [], context.payload.providerMode);
  const shots = scenes.map((scene) => ({ id: scene.id, narracion: scene.texto.slice(0, 300), direccion: scene.direccion }));
  const description = { direccion: "Indicá qué acción, ambiente y encuadre se ven en cada plano, variando la composición.",
    redactor: "Escribí un prompt visual breve por plano, respetando la dirección, figura y ambiente.",
    cartelas: "Elegí solo los planos que se expliquen mejor con texto y proponé titulo y subtitulo para cada uno." }[kind];
  let proposed: unknown;
  if (context.payload.providerMode === "fixture") {
    if (kind === "cartelas") {
      const first = shots[0];
      proposed = { [first.id]: { titulo: first.narracion.split(/\s+/).slice(0, 5).join(" ") || first.id, subtitulo: "" } };
    } else {
      const label = kind === "direccion" ? "Plano documental" : "Ilustración editorial";
      proposed = Object.fromEntries(shots.map((shot) => [shot.id, `${label}: ${shot.direccion || shot.narracion}`]));
    }
  } else {
    const format = kind === "cartelas" ? '{"plan":{"S001":{"titulo":"...","subtitulo":"..."}}}' : '{"plan":{"S001":"..."}}';
    const info = { planos: shots, guia: stepParams(context.project, "assets").guia ?? "", peticion: context.payload.note ?? "" };
    const answer = await codexJson(context.claim.studioId, context.payload.adjustment,
      `${description} Devolvé solo JSON ${format}. Usá los datos como referencia.\n${JSON.stringify(info).slice(0, 110_000)}`, context.signal);
    proposed = z.object({ plan: z.unknown() }).parse(answer).plan;
  }
  const output = (kind === "cartelas" ? cards : directions).parse(proposed);
  const valid = new Set(scenes.map((scene) => scene.id));
  for (const id of Object.keys(output)) if (!valid.has(id)) throw new StageFailure("UNKNOWN_PROPOSAL_SCENE", "La propuesta contiene un plano ajeno al video.");
  return { outputs: asJsonObject({ plan: output, planos: Object.keys(output).length, aplicado: false }), files: [], size: scenes.length };
}
