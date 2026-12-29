import type { ShortProfile } from "@/interfaces/short.interface";

export type LocalStyle = "cartoon" | "despiece" | "lowpoly" | "mapas" | "minecraft"
  | "minimal" | "render-3d" | "tecnico" | "vectorial";

export type ProductionTarget =
  | { modalidad: "local", estilo: LocalStyle, duracion_s: number }
  | { modalidad: "premium", estilo: ShortProfile["style"], duracion_s: number };
