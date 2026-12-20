import { motionPlan } from "@/schemas/motion.schema";
import type { ProjectDetails } from "@/server/repository/project.repository";
import { stepOutputs, stepParams } from "./context";

export function resolvedMotionPlan(project: ProjectDetails) {
  return motionPlan.safeParse(stepParams(project, "callouts").plan_movimiento ?? stepParams(project, "assets").plan_movimiento ?? stepOutputs(project, "guion").plan_movimiento ?? stepOutputs(project, "assets").plan_movimiento);
}
