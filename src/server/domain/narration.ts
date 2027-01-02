import { z } from "zod";
import { localDuration } from "@/constants/animation.constant";
import { LOCAL_RELEASE_SECONDS } from "@/constants/story.constant";
import { StageFailure } from "@/server/errors/job-errors";
import { wordMark, type WordMark } from "./pcm";

const token = (text: string) => text.toLocaleLowerCase("es").replace(/[^\p{L}\p{N}]/gu, "");
const units = "cero uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciséis diecisiete dieciocho diecinueve veinte veintiuno veintidós veintitrés veinticuatro veinticinco veintiséis veintisiete veintiocho veintinueve".split(" ");
const tens = "treinta cuarenta cincuenta sesenta setenta ochenta noventa".split(" ");

function pronunciation(text: string) {
  const digits = token(text);
  if (!/^(0|[1-9]\d?)$/.test(digits)) return [digits];
  const number = Number(digits);
  if (number < units.length) return [units[number]];
  const decade = tens[Math.floor(number / 10) - 3];
  return number % 10 ? [decade, "y", units[number % 10]] : [decade];
}

export function alignWords(visible: string[], marks: WordMark[], offset: number) {
  if (marks.some((mark, index) => mark.s < (marks[index - 1]?.e ?? 0) || mark.e <= mark.s)) return [];
  let cursor = 0;
  const aligned = [];
  for (const text of visible) {
    const first = marks[cursor];
    if (!first || !token(text)) return [];
    let expected = pronunciation(text);
    if (token(first.w) === token(text)) expected = [token(text)];
    const span = marks.slice(cursor, cursor + expected.length);
    if (expected.some((part, index) => token(span[index]?.w ?? "") !== part)) return [];
    aligned.push({ indice: offset + aligned.length, visible: text, hablado: span.map(mark => mark.w).join(" "),
      w: text, s: first.s, e: span[span.length - 1].e });
    cursor += span.length;
  }
  return cursor === marks.length ? aligned : [];
}

const localAudio = z.object({
  estimadas: z.literal(false), simulado: z.literal(false), duracion: z.number().positive(),
  palabras: z.array(wordMark).min(1),
  bloques: z.array(z.object({ texto: z.string(), t_in: z.number().nonnegative(), t_out: z.number().positive() })).min(1),
});

export function requireLocalTiming(raw: unknown) {
  const audio = localAudio.safeParse(raw).data;
  if (!audio) throw new StageFailure("EDITORIAL_TIMING_REQUIRED", "La aprobación local requiere marcas reales en cada palabra.");
  const { palabras, bloques, duracion } = audio;
  let cursor = 0;
  let boundary = 0;
  for (const block of bloques) {
    if (block.t_in !== boundary || block.t_out <= boundary) invalidTiming();
    for (const text of block.texto.replace(/<[^<>]*>/g, "").trim().split(/\s+/u)) {
      const mark = palabras[cursor++];
      if (!mark || mark.w !== text || mark.s < boundary || mark.e <= mark.s || mark.e > block.t_out) invalidTiming();
      boundary = mark.e;
    }
    boundary = block.t_out;
  }
  if (cursor !== palabras.length || boundary > duracion) invalidTiming();
  const end = Number((palabras[palabras.length - 1].e + LOCAL_RELEASE_SECONDS).toFixed(3));
  if (end < localDuration.min || end > localDuration.max || duracion < end || duracion > localDuration.max || bloques[0].t_out > 2) {
    throw new StageFailure("EDITORIAL_DURATION", `Cierre medido en ${end} s. Ajustá el guion y regrabá para llegar a ${localDuration.min}–${localDuration.max} s sin cortar ni rellenar. Gancho de hasta 2 s.`);
  }
  return end;
}

function invalidTiming(): never {
  throw new StageFailure("EDITORIAL_TIMING_REQUIRED", "Regrabá los bloques con marcas incompletas o fuera del corte.");
}
