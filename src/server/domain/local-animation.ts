import { renderLimits } from "@/constants/animation.constant";
import type { LocalStyle } from "@/types/production.type";

function adapter<Style extends LocalStyle>(style: Style) {
  return Object.freeze({
    style,
    enabled: false,
    sandbox: Object.freeze({
      executable: "/opt/delta/bin/" + style,
      network: "none",
      environment: Object.freeze({}),
      ...renderLimits,
    }),
  });
}

export const localAdapters = Object.freeze({
  cartoon: adapter("cartoon"),
  despiece: adapter("despiece"),
  lowpoly: adapter("lowpoly"),
  mapas: adapter("mapas"),
  minecraft: adapter("minecraft"),
  minimal: adapter("minimal"),
  "render-3d": adapter("render-3d"),
  tecnico: adapter("tecnico"),
  vectorial: adapter("vectorial"),
} satisfies { [Style in LocalStyle]: { style: Style } });
