import catalog from "@/constants/image-settings-catalog.json";
import { effectiveSettings, settingsInput } from "@/server/domain/settings";
import { jsonBody, studioRoute } from "@/server/http/route";
import { loadSettings, saveSettings } from "@/server/repository/settings.repository";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export function GET(request: Request) {
  return studioRoute(request, false, async (studioId) => jsonResponse({ ...catalog, ajustes: effectiveSettings(await loadSettings(studioId)) }));
}

export function PUT(request: Request) {
  return studioRoute(request, true, async (studioId) => {
    const input = await jsonBody(request, settingsInput);
    const values = Object.fromEntries(Object.entries(input).filter((entry) => Object.hasOwn(input, entry[0])));
    return jsonResponse({ ajustes: effectiveSettings(await saveSettings(studioId, values)), costes: catalog.costes });
  });
}
