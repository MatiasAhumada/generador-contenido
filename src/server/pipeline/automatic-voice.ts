import type { VoiceBeat } from "@/schemas/voice-direction.schema";
import type { CartoonAnimation } from "@/schemas/automatic-short.schema";

// Editorial metadata stays separate from the transcript sent to Cartesia.
export function automaticVoiceBeat(text: string, scene: Pick<CartoonAnimation, "elenco" | "reaccion">): VoiceBeat {
  const surprised = scene.elenco.some(actor => actor.gesto === "sorpresa") || /^[¿¡]/.test(text.trim());
  const relieved = scene.elenco.some(actor => actor.gesto === "sonreir") || /alivi|tranquil/i.test(scene.reaccion);
  const low = !surprised && !relieved && scene.elenco.some(actor => actor.gesto === "pensar");
  const intencion = surprised ? "sorpresa" : relieved ? "alivio" : low ? "mas_bajo" : "natural";
  const sentences = text.trim().split(/(?<=[.!?…])\s+/u).filter(Boolean);
  const phrases = sentences.length <= 3 ? sentences : [sentences.slice(0, Math.ceil(sentences.length / 2)).join(" "), sentences.slice(Math.ceil(sentences.length / 2)).join(" ")];
  return { intencion, ritmo: 1, pausa_antes: surprised ? .08 : 0, pausa_despues: relieved ? .18 : .1,
    frases: phrases.map((phrase, index) => ({ texto: phrase, intencion, pausa_despues: index === phrases.length - 1 ? .12 : surprised ? .2 : .08 })) };
}
