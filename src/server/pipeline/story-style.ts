import { STORY_SECONDS } from "@/constants/story.constant";
import { z } from "zod";
import { storyStyle, storyBeats } from "@/schemas/story-style.schema";
import { asJsonObject } from "@/server/domain/json";
import type { HybridDirection } from "@/schemas/hybrid.schema";
export function storyStyleOf(config: unknown) { return storyStyle.safeParse(asJsonObject(config).preset_narrativo).data ?? "clasico"; }
export const dynamicStoryInstruction = "ESTILO HISTORIA DINÁMICA: diseña un gancho VISUAL que ocurra entre 0 y 2 segundos. El problema debe entenderse con la voz apagada. El primer beat debe ocurrir a más tardar a los 2 s. Cada escena tiene una acción y un resultado visibles, anticipación/reacción y un corte con intención. Muestra la resolución antes de explicarla. No incluyas CTA comercial, pedido de compra, like ni suscripción por defecto. Entrega historia con gancho_0_2s, problema_sin_sonido, cortes_con_intencion, resolucion_visible y cta_comercial:false. Decide por valor narrativo qué 0–2 escenas requieren actuación orgánica en video y cuáles se cuentan mejor con gráficos editables. Una placa quieta no es un clip de actuación. Textos, ficha digital, búsquedas y números van como overlays legibles; no los hornees en imágenes. Mantén originales historia e identidad visual; no copies creadores ni sus escenas. Respeta referencias explícitas y no cambies la voz ni sus opciones.";
export function stampStory(direction: HybridDirection, config: unknown, fixture = false): HybridDirection {
  const preset = storyStyleOf(config);
  const historia = preset === "historia_dinamica" ? storyBeats.parse(direction.historia ?? (fixture ? { gancho_0_2s: "Mostrar dos objetos indistinguibles y una reacción antes de explicar.", problema_sin_sonido: "La elección equivocada se ve en el plano.", cortes_con_intencion: "Cortar de problema a búsqueda y a prueba visible.", resolucion_visible: "La comprobación visual permite elegir el objeto correcto.", cta_comercial: false } : undefined)) : undefined;
  return { ...direction, escenas: preset === "historia_dinamica" ? direction.escenas.map((scene, index) => index === 0 ? { ...scene, beat: Math.min(2, scene.beat) } : scene) : direction.escenas, preset_narrativo: preset, ...(historia && { historia }) };
}

export const cartoonCard = {
  version: 1,
  personaje: "Luma, inventora de ojos redondos, flequillo asimétrico y anteojos",
  proporciones: "Dos cabezas de alto, torso trapezoidal, extremidades redondeadas",
  paleta: { tinta: "#172d35", fondo: "#fae6bf", suelo: "#b6d6cb", acento: "#ed764e" },
  protagonista: { id: "P001", nombre: "Luma", piel: "#bb7454", pelo: "#322841", ropa: "#ed764e", accesorio: "anteojos", altura: "media" },
  expresiones: ["pensar", "sorpresa", "mostrar", "senalar", "sonreir"],
} as const;

export function cartoonBases(config: unknown) {
  const settings = asJsonObject(config);
  const profile = asJsonObject(settings.shorts ?? {});
  if (profile.modalidad !== "premium" || profile.style !== "comic" || profile.duration !== STORY_SECONDS) return;
  return z.union([z.literal(4), z.literal(6)]).optional().parse(settings.caricatura_v1);
}
