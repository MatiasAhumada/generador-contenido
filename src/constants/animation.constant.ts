import type { LocalStyle } from "@/types/production.type";

export const animationStyles = [
  "cartoon", "despiece", "lowpoly", "mapas", "minecraft",
  "minimal", "render-3d", "tecnico", "vectorial",
] as const satisfies readonly LocalStyle[];

export const localDuration = { min: 55, max: 59, target: 57 } as const;
export const renderLimits = { timeoutMs: 120_000, memoryMiB: 512 } as const;
