import { localDuration } from "@/constants/animation.constant";
import { LOCAL_RELEASE_SECONDS } from "@/constants/story.constant";
import { alignWords } from "@/server/domain/narration";
import { estimatedMarks } from "@/server/domain/pcm";

const shots = [
  ["¡Desapareció la Luna!", "¡Desapareció la Luna!"],
  ["Desde mi estación azul ya no se veía su luz.", "Mi estación azul quedó a oscuras."],
  ["Anoche brillaba justo encima de la torre de control de nuestra base espacial.", "Anoche brillaba sobre la torre."],
  ["Levanté la mano para pedir ayuda por la radio de emergencia.", "Pedí ayuda por radio."],
  ["En la estación rosa me contestaron con una noticia inesperada.", "La estación rosa contestó enseguida."],
  ["Ellos podían verla perfectamente desde el otro lado del valle.", "Desde el valle todavía la veían."],
  ["Pensé que tal vez se había roto mi cámara exterior.", "¿Se había roto mi cámara?"],
  ["Decidí visitar el jardín para buscar una segunda pista.", "Fui al jardín a investigar."],
  ["En el jardín verde las flores seguían mirando hacia arriba.", "Las flores verdes miraban hacia arriba."],
  ["Pero todas las estrellas habían desaparecido también del cielo nocturno.", "También faltaban las estrellas."],
  ["Una cámara rota jamás podría apagar tantas luces al mismo tiempo.", "Mi cámara no podía apagar estrellas."],
  ["Entonces sentí una gota fría caer sobre mi pequeña antena.", "Una gota cayó sobre mi antena."],
  ["Corrí al taller naranja para consultar el mapa del tiempo.", "Consulté el mapa del taller naranja."],
  ["Una enorme mancha blanca avanzaba lentamente sobre nuestra estación azul.", "Una mancha blanca cubría mi estación."],
  ["Seguí su recorrido con el dedo hasta encontrar el valle.", "Seguí su rumbo hacia el valle."],
  ["Justo entonces mis amigos avisaron que tampoco veían la Luna.", "Entonces el valle perdió la Luna."],
  ["Subí al mirador violeta y esperé mirando hacia el oeste.", "Esperé en el mirador violeta."],
  ["Primero apareció una estrella diminuta entre dos jirones de nubes.", "Una estrella asomó entre las nubes."],
  ["Después apareció la Luna entera en el mismo lugar de siempre.", "Después reapareció la Luna."],
  ["La Luna nunca se fue, solamente pasó una nube enorme delante nuestro.", "Solo era una nube de paso."],
];

export const pilotFps = 24;

export function pilotTimeline(version: "dense" | "short") {
  const lines = shots.map(([dense, short]) => {
    return version === "dense" ? dense : short;
  });
  const tokens = lines.flatMap(line => line.split(" "));
  const marks = estimatedMarks(lines.join(" "), localDuration.target - LOCAL_RELEASE_SECONDS);
  const words = alignWords(tokens, marks, 0);
  if (words.length !== tokens.length) throw new Error("Marcas de piloto incompletas");
  let cursor = 0;
  const cuts = lines.map((line, index) => {
    const start = words[cursor].s;
    cursor += line.split(" ").length;
    return { start, end: words[cursor - 1].e, stage: Math.floor(index / 4), shot: index % 3 };
  });
  function poseAt(frame: number) {
    const time = frame / pilotFps;
    const cut = cuts.findLast(entry => entry.start <= time);
    if (!cut) throw new RangeError("Cuadro anterior al piloto");
    const word = words.find(mark => time >= mark.s && time < mark.e);
    const phase = Math.min(1, (time - cut.start) / (cut.end - cut.start));
    return { time, shot: cut.shot, stage: cut.stage, lift: Math.sin(Math.PI * phase), caption: word?.visible ?? "" };
  }
  return { words, cuts, poseAt, estimadas: true, simulado: true };
}
