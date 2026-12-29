import { localDuration } from "./animation.constant";

export const STORY_SECONDS = 45;
export const MIN_STORY_SECONDS = 35;
export const LOCAL_VOICE_PENDING = "Falta validar dicción en español y sincronía de Sarah con una muestra autorizada.";
export const LOCAL_RELEASE_SECONDS = 0.35;

export function storyTiming(mode: "premium" | "local") {
  if (mode === "local") {
    return `Usá voseo rioplatense. Ajustá el guion para que la última palabra más ${LOCAL_RELEASE_SECONDS} s dure entre ${localDuration.min} y ${localDuration.max} s con la voz procesada. Priorizá claridad, sin cortar ni rellenar con silencios.`;
  }
  return "Respetá la duración del perfil premium.";
}

export const STORY_IDEAS = [
  "Ficción. Dos clientes llegan a la barbería con el mismo turno y ninguno quiere ceder.",
  "Ficción. En un taller, una técnica descubre que el teléfono perdido oculta una pista bajo la funda.",
  "Ficción. Una caja llega al teatro con una carta que solo puede abrirse después del último aplauso.",
  "¿Por qué vemos siempre la misma cara de la Luna? Investigá el mecanismo y un detalle inesperado.",
  "¿Cómo se orientan las abejas? Investigá qué información transmite su baile.",
  "Ficción. Una relojera descubre que cada minuto que arregla desaparece de su propio reloj.",
];
