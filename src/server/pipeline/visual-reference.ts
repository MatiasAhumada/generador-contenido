import { visualReference } from "@/schemas/visual-reference.schema";
import { asJsonObject } from "@/server/domain/json";
import { StageFailure } from "@/server/errors/job-errors";
import { codexJson } from "@/server/providers/codex";
import { analyzeVisualBytes } from "@/server/providers/reference-analysis";
import { updateReferenceState } from "@/server/services/visual-reference.service";
import { projectBlob, type StageContext } from "./context";

export function referenceOf(context: Pick<StageContext, "project">) { return visualReference.safeParse(asJsonObject(context.project.config).referencia_visual).data; }
export async function analyzeReference(context: StageContext, analyzer: typeof codexJson = codexJson) {
  const reference = referenceOf(context); if (!reference) return undefined;
  if (reference.estado === "lista" && reference.ficha) return reference;
  const update = async (next: typeof reference) => { const clean = JSON.parse(JSON.stringify(next)); await updateReferenceState(context.claim.studioId, context.project.publicId, clean); context.project.config = { ...asJsonObject(context.project.config), referencia_visual: asJsonObject(clean) }; };
  await update({ ...reference, estado: "analizando", motivo: undefined });
  await context.update(0.03, "Analizando la referencia visual con Codex");
  try {
    const bytes = await projectBlob(context, reference.path);
    const ficha = await analyzeVisualBytes(context.claim.studioId, context.payload.adjustment, bytes, context.signal, context.payload.providerMode === "fixture", analyzer);
    const ready = visualReference.parse(JSON.parse(JSON.stringify({ ...reference, estado: "lista", ficha, simulado: context.payload.providerMode === "fixture", motivo: undefined })));
    await update(ready); return ready;
  } catch (error) {
    if (context.signal.aborted) throw context.signal.reason;
    const code = error instanceof StageFailure ? error.code : "REFERENCE_ANALYSIS_INVALID";
    const motivo = code === "CODEX_LOGIN_REQUIRED" ? "Volvé a conectar Codex para analizar la foto." : `Codex no pudo analizar la imagen (${code}). Reemplazala, reintentá o quitá la referencia para continuar sin ella.`;
    await update({ ...reference, estado: "error", motivo, ficha: undefined });
    throw new StageFailure("REFERENCE_ANALYSIS_FAILED", motivo, { cause: error });
  }
}
