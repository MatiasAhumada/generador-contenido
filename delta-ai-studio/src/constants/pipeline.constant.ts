import { z } from "zod";

export const stepKeySchema = z.enum(["ingesta", "brief", "guion", "voz", "revision_audio", "assets", "callouts", "render"]);
export const STEP_KEYS = stepKeySchema.options;
export type StepKey = z.infer<typeof stepKeySchema>;

export const PIPELINE: Record<StepKey, { name: string; dependencies: StepKey[]; hasUnits: boolean }> = {
  ingesta: { name: "Origen", dependencies: [], hasUnits: false },
  brief: { name: "Brief", dependencies: ["ingesta"], hasUnits: false },
  guion: { name: "Guion", dependencies: ["ingesta", "brief"], hasUnits: false },
  voz: { name: "Voz", dependencies: ["guion"], hasUnits: false },
  revision_audio: { name: "Revisión de audio", dependencies: ["voz"], hasUnits: false },
  assets: { name: "Vídeo", dependencies: ["guion", "voz"], hasUnits: true },
  callouts: { name: "Subtítulos", dependencies: ["assets"], hasUnits: true },
  render: { name: "Render", dependencies: ["callouts"], hasUnits: true },
};
