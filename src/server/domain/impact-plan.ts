import { z } from "zod";
import { localSeconds } from "@/schemas/production-plan.schema";
import { renderLimits } from "@/constants/animation.constant";

export const blenderPilot = {
  version: [4, 5, 14],
  binaryHash: "57fa1d294ea76448c3bec84ca758caf4629611330abba7dcf55bb0c56a0a15ab",
  scriptHash: "750c6fe6dedf1f538fe0447c0aae9318bf657f00ae52cd88061da11110186599",
  fps: 2,
  threads: 4,
  memoryBytes: renderLimits.memoryMiB * 1024 ** 2,
  timeoutMs: renderLimits.timeoutMs,
  root: ".local",
  script: "src/server/pipeline/blender/amber.py",
} as const;

const scene = z.strictObject({
  style: z.literal("render-3d"),
  scene: z.literal("amber"),
  duration: localSeconds.int(),
});

export function impactPlan(input: unknown) {
  const plan = scene.parse(input);
  const frames = plan.duration * blenderPilot.fps;
  const periodSeconds = 6;
  const impacts = Array.from({ length: frames }, (_, index) => {
    const phase = index / blenderPilot.fps / periodSeconds;
    return Number((1 - Math.abs(Math.cos(Math.PI * phase))).toFixed(4));
  });
  return { ...plan, impacts };
}
