import { z } from "zod";
import { localDuration } from "@/constants/animation.constant";

const mark = z.strictObject({
  second: z.number().nonnegative(),
  label: z.string().regex(/^[\p{L}\p{N} ¿?¡!.,]+$/u).min(1).max(16),
});

const common = {
  duration: z.number().min(localDuration.min).max(localDuration.max),
  marks: z.array(mark).min(3).max(6),
};

export const graphicPlan = z.discriminatedUnion("style", [
  z.strictObject({ ...common, style: z.literal("vectorial"), scale: z.number().min(1).max(1.5) }),
  z.strictObject({ ...common, style: z.literal("tecnico"), series: z.enum(["dobles", "cuadrados"]) }),
  z.strictObject({ ...common, style: z.literal("minimal"), variant: z.enum(["arbol", "escalones"]) }),
]).refine(plan => plan.marks[0]?.second === 0 && plan.marks.every(({ second }, i) =>
  (plan.marks[i + 1]?.second ?? plan.duration) - second >= 3), "Corte fuera de rango");

export type GraphicPlan = z.infer<typeof graphicPlan>;

export function checkedSeries(series: Extract<GraphicPlan, { style: "tecnico" }>["series"], count: number) {
  return Array.from({ length: count }, (_, i) => series === "dobles" ? 2 ** i : (i + 1) ** 2);
}
