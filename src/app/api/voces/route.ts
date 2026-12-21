import { providerMode } from "@/server/config/worker";
import { languageCode } from "@/server/domain/job";
import { flagSchema } from "@/server/domain/project-input";
import { ApiError } from "@/server/errors/api-error";
import { studioRoute } from "@/server/http/route";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

const fixtures = [
  { id: "voz-fixture", nombre: "Voz de prueba", name: "Voz de prueba", idioma: "es", descripcion: "", genero: "", nativa: true },
  { id: "11111111-1111-4111-8111-111111111111", nombre: "Micaela", name: "Micaela", idioma: "es", descripcion: "", genero: "", nativa: true },
  { id: "22222222-2222-4222-8222-222222222222", nombre: "Felipe", name: "Felipe", idioma: "es", descripcion: "", genero: "", nativa: true },
];

export function GET(request: Request) {
  return studioRoute(request, false, async () => {
    const query = new URL(request.url).searchParams;
    const language = languageCode.optional().parse(query.get("idioma") ?? undefined);
    flagSchema.parse(query.get("solo_nativas") ?? query.get("nativas") ?? undefined);
    let voices;
    if (providerMode() === "fixture") voices = fixtures.filter((voice) => !language || voice.idioma === language);
    else throw new ApiError(410, "LEGACY_VOICE_CATALOG", "Usá el catálogo de voces de OpenRouter para nuevas narraciones.");
    return jsonResponse({ voces: voices, total: voices.length });
  });
}
