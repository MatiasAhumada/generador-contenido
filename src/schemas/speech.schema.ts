import { z } from "zod";

export const speechModel = z.enum(["elevenlabs/eleven-v4-turbo", "elevenlabs/eleven-v4"]);
export type SpeechModel = "elevenlabs/eleven-v4-turbo" | "elevenlabs/eleven-v4";
export const defaultVoice = {
  proveedor: "openrouter", modelo_openrouter: speechModel.enum["elevenlabs/eleven-v4-turbo"], voz_openrouter: "sarah",
} as const;
