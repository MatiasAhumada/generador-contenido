export type SpatialPlan = {
  duration: number;
  cue: { visible: string; s: number; e: number };
} & (
  | { style: "lowpoly"; pixel: 1 | 2 | 4; fog: number }
  | { style: "minecraft"; height: number }
  | { style: "mapas"; route: [number, number][]; source: string; projection: string }
  | { style: "despiece"; parts: string[] }
);
