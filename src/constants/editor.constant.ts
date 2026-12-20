import { AudioLines, Clapperboard, FileText, Images, NotebookPen } from "lucide-react";

export const EDITOR_SECTIONS = [
  { id: "material", label: "Material", icon: NotebookPen, stage: "origen", step: "ingesta", number: "01", description: "Dale un punto de partida a tu historia y definí su formato." },
  { id: "guion", label: "Guion", icon: FileText, stage: "guion", step: "guion", number: "02", description: "Revisá la narración, ajustá sus bloques y prepará la próxima versión." },
  { id: "voz", label: "Voz", icon: AudioLines, stage: "voz", step: "voz", number: "03", description: "Escuchá la narración y elegí cómo va a sonar tu historia." },
  { id: "imagenes", label: "Imágenes", icon: Images, stage: "imagenes", step: "assets", number: "04", description: "Revisá las escenas y definí el lenguaje visual del proyecto." },
  { id: "montaje", label: "Montaje", icon: Clapperboard, stage: "montaje", step: "render", number: "05", description: "Previsualizá el video y ajustá su composición y sonido." },
] as const;

export const EDITOR_LIMITS = { title: 1000, source: 400000, instructions: 50000, note: 6000, sample: 900, voiceId: 128, guide: 10000, referenceBytes: 10 * 1024 * 1024 };
export const FORMAT_OPTIONS = [{ value: "vertical", label: "Vertical · 9:16" }, { value: "horizontal", label: "Horizontal · 16:9" }];
export const EFFORT_OPTIONS = [{ value: "low", label: "Bajo" }, { value: "medium", label: "Medio" }, { value: "high", label: "Alto" }, { value: "xhigh", label: "Muy alto" }, { value: "max", label: "Máximo" }];
export const SPEED_OPTIONS = [{ value: "slowest", label: "Muy lenta" }, { value: "slow", label: "Lenta" }, { value: "normal", label: "Normal" }, { value: "fast", label: "Rápida" }, { value: "fastest", label: "Muy rápida" }];
export const TRANSITION_OPTIONS = [{ value: "corte", label: "Corte" }, { value: "fundido", label: "Fundido" }, { value: "negro", label: "Fundido a negro" }, { value: "flash-through-white", label: "Destello blanco" }, { value: "wipe-left", label: "Barrido lateral" }, { value: "circle-open", label: "Iris" }, { value: "zoom-in", label: "Zoom de entrada" }];
