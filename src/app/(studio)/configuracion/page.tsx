import { StudioSettings } from "@/components/studio/settings";
import { effectiveSettings } from "@/server/domain/settings";
import { loadSettings } from "@/server/repository/settings.repository";
import { requirePageSession } from "@/server/services/page-session";
import { providerStatus } from "@/server/services/provider.service";
import { providerMode } from "@/server/config/worker";

export const metadata = { title: "Ajustes" };

export default async function SettingsPage() {
  const { studioId } = await requirePageSession("/configuracion");
  const [settings, providers] = await Promise.all([loadSettings(studioId), providerStatus(studioId)]);
  const initialProviders = { cartesia: { puesta: Boolean(providers.cartesia?.puesta) },
    openrouter: { puesta: Boolean(providers.openrouter?.puesta) }, jamendo: { puesta: Boolean(providers.jamendo?.puesta) },
    freesound: { puesta: Boolean(providers.freesound?.puesta) } };
  return <StudioSettings quality={effectiveSettings(settings).calidad_imagen} initialProviders={initialProviders} simulated={providerMode() === "fixture"} />;
}
