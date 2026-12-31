import type { SpatialPlan } from "@/types/spatial.type";
import { z } from "zod";
import { localDuration } from "@/constants/animation.constant";
import { island } from "@/constants/island.constant";

const word = z.string().trim().min(1).max(14).regex(/^[\p{L}\p{N}¡!¿?.,]+$/u);
const timing = {
  duration: z.number().min(localDuration.min).max(localDuration.max),
  cue: z.strictObject({ visible: word, s: z.number().nonnegative(), e: z.number().positive() }),
};
const point = z.tuple([z.number().min(-25).max(-13), z.number().min(63).max(67)]);
const route = z.array(point).min(2).max(32).refine(points => points.every(([lon, lat], index) => {
  const previous = points[index - 1];
  return !previous || Math.hypot(lon - previous[0], lat - previous[1]) >= .05;
}));

const spatialPlan = z.discriminatedUnion("style", [
  z.strictObject({ ...timing, style: z.literal("lowpoly"), pixel: z.union([z.literal(1), z.literal(2), z.literal(4)]),
    fog: z.number().min(0).max(.08) }),
  z.strictObject({ ...timing, style: z.literal("minecraft"), height: z.int().min(2).max(8) }),
  z.strictObject({ ...timing, style: z.literal("mapas"), route,
    source: z.literal(island.source), projection: z.literal(island.projection) }),
  z.strictObject({ ...timing, style: z.literal("despiece"),
    parts: z.array(word).min(2).max(6).refine(parts => new Set(parts).size === parts.length) }),
]).refine(({ cue, duration }) => cue.s < cue.e && cue.e <= duration);

export function parseSpatialPlan(input: unknown): SpatialPlan { return spatialPlan.parse(input); }

export function projectIsland([lon, lat]: readonly [number, number]): [number, number] {
  const [centerLon, centerLat] = island.center;
  return [(lon - centerLon) * Math.cos(centerLat * Math.PI / 180) * 1.55, (lat - centerLat) * 1.55];
}
