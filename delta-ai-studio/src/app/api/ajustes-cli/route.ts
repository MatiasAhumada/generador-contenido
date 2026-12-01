import { studioRoute } from "@/server/http/route";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

const modes = ["gpt-6-luna", "gpt-6.1-sol", "gpt-6-astra"];
const defaultChoice = { modelo: "gpt-6-luna", esfuerzo: "high" };
const CATALOG = {
  proveedor: "codex", modelos: modes, esfuerzos: ["low", "medium", "high", "xhigh", "max"],
  por_defecto: defaultChoice, fases: { guion: defaultChoice, revision_audio: defaultChoice },
};

export function GET(request: Request) {
  return studioRoute(request, false, async () => jsonResponse(CATALOG));
}
