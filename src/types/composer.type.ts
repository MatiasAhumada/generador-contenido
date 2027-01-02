import type { LocalStyle } from "./production.type";
import type { SpeechModel } from "@/schemas/speech.schema";

export type ComposerTarget =
  | { modalidad: "local"; estilo: LocalStyle; modelo: SpeechModel }
  | { modalidad: "premium"; bases: 4 | 6; modelo: SpeechModel };

export type ComposerEstimate = {
  total: string | null;
  rates: string[];
  disponible: boolean;
  simulado: boolean;
};

export type SceneFrames = {
  budget?: { limit: string; committed: string; available: string };
  timeline: string;
  duration: number;
  scenes: {
    id: string; block: string; start: number; end: number; action: string;
    frame: { id: string; estado: string; layout?: string; captions?: boolean; url: string | null; simulado: boolean } | null;
    quote: { token: string; amount: string } | null;
  }[];
};

export type VoiceChoice = {
  modo: "automatica" | "manual";
  proveedor: "openrouter";
  modelo: SpeechModel;
  id: string;
};
