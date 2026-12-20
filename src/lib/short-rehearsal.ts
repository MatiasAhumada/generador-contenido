/** Reversible editorial rehearsal. Times are absolute positions in the saved voice. */
export type SpeechMark = { w: string; s: number; e: number };
export function rehearsalCaption(marks:SpeechMark[],time:number) {
  let start=0;
  for(let i=0;i<marks.length;i++) {
    const last=i===marks.length-1||/[.!?…]$/.test(marks[i].w)||marks[i+1].s-marks[i].e>.4||i-start>=5;
    if(last){if(time>=marks[start].s&&time<=marks[i].e)return marks.slice(start,i+1);start=i+1;}
  }
  return [];
}
export type RehearsalShot = {
  id: string;
  /** Word whose onset triggers this change of action. The first shot starts at zero. */
  word: number;
  edge?: "start" | "end";
  action: string;
  reaction: string;
  layers: string[];
  motion: string;
  paidVideo?: boolean;
};
export type RehearsalInput = {
  duration: number;
  marks: SpeechMark[];
  marksOrigin: "provider" | "estimated" | "unknown";
  shots: RehearsalShot[];
  assets: { id: string; checksum: string }[];
  continuity: { character: string; wardrobe: string; props: string[] };
  /** Meaningful visible action after the last spoken word; never an empty hold. */
  endingAction: string;
};
export function planRehearsal(input: RehearsalInput) {
  const at = (shot: RehearsalShot) => shot.edge === "end" ? input.marks[shot.word]?.e : input.marks[shot.word]?.s;
  if (Math.abs(input.duration - 30) > .001) throw new Error("La prueba requiere voz real de 30 segundos; revisá el guion y sus acciones antes de montar.");
  if (input.marksOrigin !== "provider" || !input.marks.length) throw new Error("Faltan marcas reales de locución; no se inventan tiempos de sincronía.");
  for (const [index, mark] of input.marks.entries()) {
    if (!Number.isFinite(mark.s) || !Number.isFinite(mark.e) || mark.s < 0 || mark.e <= mark.s || mark.e > input.duration || (index && mark.s < input.marks[index - 1].s)) throw new Error("Marcas de voz inválidas.");
  }
  if (!input.shots.length || input.shots[0].word !== 0) throw new Error("La apertura debe empezar con la primera palabra.");
  if (input.shots.filter(shot => shot.paidVideo).length > 1) throw new Error("La modalidad económica admite como máximo un clip pago.");
  if (!input.continuity.character.trim() || !input.continuity.wardrobe.trim() || !input.continuity.props.length) throw new Error("Falta la continuidad de personaje, vestuario y objetos.");
  const assets = new Map(input.assets.map(asset => [asset.id, asset.checksum]));
  if (assets.size !== input.assets.length || input.assets.some(asset => !asset.checksum.trim())) throw new Error("Registro de capas inválido.");
  if (input.duration - input.marks.at(-1)!.e > .35 && !input.endingAction.trim()) throw new Error("El cierre necesita una acción visible, no silencio de relleno.");
  const ids = new Set<string>();
  const shots = input.shots.map((shot, index) => {
    if (ids.has(shot.id)) throw new Error("ID de plano repetido.");
    ids.add(shot.id);
    if (!Number.isInteger(shot.word) || !input.marks[shot.word] || (index && shot.word <= input.shots[index - 1].word)) throw new Error("Los cambios de acción deben seguir las marcas de voz.");
    if (!shot.action.trim() || !shot.reaction.trim() || !shot.motion.trim()) throw new Error("Cada plano necesita acción, reacción y movimiento de capas.");
    if (!shot.layers.length || shot.layers.some(layer => !assets.has(layer))) throw new Error("El plano referencia capas que no están guardadas.");
    if (index && shot.action === input.shots[index - 1].action && shot.reaction === input.shots[index - 1].reaction) throw new Error("El corte debe cambiar la acción; otro zoom no crea un plano.");
    const start = index ? at(shot)! : 0;
    const next = input.shots[index + 1];
    const end = next ? at(next) : input.duration;
    if (end == null || end - start < .12) throw new Error("Frontera de plano inválida.");
    return { ...shot, start, end, assets: shot.layers.map(id => ({ id, checksum: assets.get(id)! })) };
  });
  return { duration: input.duration, shots, subtitles: input.marks, audioRate: 1 as const, continuity: input.continuity, endingAction: input.endingAction };
}

/** Prices are supplied by a quote, never inferred from the number of shots. */
export function rehearsalQuote(input: { committed: number; images: number[]; voice: number; clip: number | null; paidClips: number; limit: number }) {
  if (input.paidClips !== 0 && input.paidClips !== 1) throw new Error("Máximo un clip pago.");
  const values = [input.committed, ...input.images, input.voice, input.limit, ...(input.clip == null ? [] : [input.clip])];
  if (values.some(value => !Number.isFinite(value) || value < 0)) throw new Error("Cotización inválida.");
  const pending = input.images.reduce((sum, value) => sum + value, 0) + input.voice + (input.paidClips ? input.clip ?? Infinity : 0);
  const total = input.committed + pending;
  return { pending, total, limit: Math.min(1.5, input.limit), fits: total <= Math.min(1.5, input.limit), fallback: "layers" as const, autoRetry: false as const };
}
