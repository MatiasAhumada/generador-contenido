import type { StudioDetail, StudioJob } from "@/components/studio/api";

export interface ShortProfile {
  version: 1;
  duration: 30 | 45 | 60;
  style: "editorial" | "3d" | "comic";
}

export interface ShortPlan {
  investigacion: { resumen: string; fuentes: { titulo: string; url: string; aporte: string }[]; avisos: string[]; simulada: boolean };
  bloques: { id: string; texto: string; direccion: string; camara: "acercar" | "alejar" | "panorama" }[];
  publicacion: { titulo: string; descripcion: string; hashtags: string[] };
  musica: { bpm: number; notas: number[]; caracter: string };
}

export interface ShortSummary {
  id: string;
  nombre: string;
  idea: string;
  duracion: number;
  estilo: ShortProfile["style"];
  actualizado: string;
  portada?: string | null;
  video: StudioDetail["video"];
  trabajo: StudioJob | null;
}
