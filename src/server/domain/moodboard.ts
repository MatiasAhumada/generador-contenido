import { createHash } from "node:crypto";
import { z } from "zod";

export const moodboardAxis = z.enum(["cara", "cuerpos", "interior", "exterior", "objeto", "diagrama"]);
export const moodboardOrigin = z.enum(["banco", "propuesta"]);
export type MoodboardAxis = "cara" | "cuerpos" | "interior" | "exterior" | "objeto" | "diagrama";

export const MOODBOARD_AXES: { id: MoodboardAxis; title: string; prompt: string }[] = [
  { id: "cara", title: "Una cara de cerca", prompt: "A single character seen in close-up, head and shoulders, front view, calm relaxed natural expression, plain flat background. Nothing else in the frame." },
  { id: "cuerpos", title: "Varias personas de cuerpo entero", prompt: "Three ordinary people standing side by side, full body, front view, plain flat background, relaxed neutral poses." },
  { id: "interior", title: "Un interior general", prompt: "A wide shot of a simple, uncluttered interior room seen from a corner: plain walls, a floor, one window and only two or three large pieces of furniture, with calm empty space. No people and no small objects." },
  { id: "exterior", title: "Un exterior general", prompt: "A wide exterior shot of an ordinary street with buildings and sky, with no people in it." },
  { id: "objeto", title: "Un objeto de cerca", prompt: "A close-up of a single everyday object resting on a flat surface, filling most of the frame, plain background. Nothing else in the frame: no people, no street, no other objects." },
  { id: "diagrama", title: "Un diagrama sencillo", prompt: "A simple schematic diagram of three boxes connected by arrows on a plain background, drawn in the same style. Each box holds a simple icon and one short word under it. No people, no street and no scenery: only the diagram." },
];

export function moodboardKey(checksums: string[]) {
  const sorted = [...checksums].sort();
  if (!sorted.length) return "";
  return createHash("sha256").update(JSON.stringify(sorted)).digest("hex");
}

export function moodboardRevision(entries: { axis: string; checksum: string }[]) {
  const sorted: string[][] = entries.map((entry) => [entry.axis, entry.checksum]).sort((left, right) => {
    const axisOrder = left[0].localeCompare(right[0]);
    if (axisOrder) return axisOrder;
    return left[1].localeCompare(right[1]);
  });
  if (!sorted.length) return "";
  return createHash("sha256").update(JSON.stringify(sorted)).digest("hex");
}

export function moodboardAxesForScene(text: string): MoodboardAxis[] {
  const normalized = text.toLocaleLowerCase("es");
  const priority: MoodboardAxis[] = [];
  if (/\b(persona|personas|personaje|personajes|mujer|hombre|niñ[oa]s?|rostro|cara|cuerpo|vecin[oa]s?|equipo)\b/.test(normalized)) priority.push("cara", "cuerpos");
  if (/\b(interior|habitaci[oó]n|casa|taller|cocina|oficina|sal[oó]n|cuarto|adentro)\b/.test(normalized)) priority.push("interior", "exterior");
  if (/\b(diagrama|proceso|componente|pieza|m[aá]quina|herramienta|pantalla|gr[aá]fico|esquema)\b/.test(normalized)) priority.push("diagrama", "objeto");
  if (!priority.length) priority.push("objeto", "cara");
  for (const axis of MOODBOARD_AXES.map((entry) => entry.id)) if (!priority.includes(axis)) priority.push(axis);
  return priority.slice(0, 4);
}
