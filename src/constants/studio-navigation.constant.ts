import { Clapperboard, LayoutGrid, Layers3, ListVideo, MessageSquare, Settings2, Trash2 } from "lucide-react";

export const STUDIO_NAVIGATION = [
  { href: "/shorts", label: "Crear shorts", icon: Clapperboard, aliases: [] },
  { href: "/studio", label: "Proyectos", icon: LayoutGrid, aliases: ["/proyecto/"] },
  { href: "/estilos", label: "Estilos", icon: Layers3, aliases: ["/estilo/"] },
  { href: "/trabajos", label: "Trabajos", icon: ListVideo, aliases: ["/trabajo/"] },
  { href: "/asistente", label: "Asistente", icon: MessageSquare, aliases: [] },
  { href: "/configuracion", label: "Ajustes", icon: Settings2, aliases: [] },
  { href: "/papelera", label: "Papelera", icon: Trash2, aliases: [] },
] as const;
