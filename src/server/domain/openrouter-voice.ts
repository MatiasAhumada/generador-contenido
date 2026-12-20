export type VoicePresentation = { id: string; nombre: string; grupo: "Femeninas" | "Masculinas" | "Otras" };

// OpenRouter publica IDs por modelo, pero no género. Sarah figura como voz
// femenina y George como barítono en la documentación de ElevenLabs:
// https://elevenlabs.io/docs/help-center/product/voices/voice-library/what-voices-are-popular-on-tik-tok-youtube-and-social-media
// https://elevenlabs.io/docs/help-center/product/voices/my-voices/what-are-default-voices
const verified: Record<string, Omit<VoicePresentation, "id">> = {
  sarah: { nombre: "Sarah", grupo: "Femeninas" },
  george: { nombre: "George", grupo: "Masculinas" },
};

export function presentOpenRouterVoices(ids: string[]): VoicePresentation[] {
  return ids.map(id => ({ id, ...(verified[id] ?? { nombre: id.replace(/[-_]/g, " ").replace(/\b\w/g, c => c.toUpperCase()), grupo: "Otras" as const }) }));
}
