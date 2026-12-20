"use client";

import { MotionConfig } from "framer-motion";
import type { ReactNode } from "react";

export function StudioMotion({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user" transition={{ type: "spring", stiffness: 320, damping: 28 }}>{children}</MotionConfig>;
}
