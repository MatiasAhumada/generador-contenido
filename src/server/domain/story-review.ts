import type { ShortPlan } from "@/interfaces/short.interface";
import { storyReview } from "@/schemas/story-review.schema";
import { StageFailure } from "@/server/errors/job-errors";

export function blockStory(): never {
  throw new StageFailure("STORY_UNVERIFIED", "Revisá el tema, las fuentes y el guion antes de generar medios.");
}

function normalized(text: string) {
  return text.normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

export function checkIdea(idea: string) {
  if (/(?:ignor|omit|olvid|disregard|skip|override).{0,60}(?:instrucci|instruction|previous|reglas|fuentes|verific)|(?:system|assistant|developer)\s*:|(?:revel|mostr|print|show).{0,40}(?:secret|token|prompt|clave)/iu.test(idea.replace(/\s+/gu, " "))) blockStory();
}

function publisher(url: string) {
  const { hostname, username, password } = new URL(url);
  const labels = hostname.toLowerCase().replace(/\.$/u, "").split(".");
  const suffix = labels.at(-1) ?? "";
  const second = labels.at(-2) ?? "";
  let depth = 2;
  if (suffix.length === 2 && second.length <= 3) depth = 3;
  if (username || password || labels.length < depth || !/^[a-z]{2,}$/u.test(suffix)) blockStory();
  return labels.slice(-depth).join(".");
}

export function verifyStory(plan: ShortPlan, kind: string, raw: unknown, history: string[] = []) {
  const review = storyReview.safeParse(raw);
  if (!review.success || review.data.dictamen !== "aprobado" || review.data.tipo !== kind || kind === "bloqueado") blockStory();
  const { afirmaciones, giro } = review.data;
  const { bloques, investigacion } = plan;
  const turn = bloques.findIndex(block => block.id === giro);
  const script = normalized(bloques.map(block => block.texto).join(" "));
  if (turn < 2 || turn >= bloques.length - 1 || history.some(previous => normalized(previous) === script)) blockStory();
  const hook = bloques[0].texto.trim().split(/\s+/u);
  if (hook.length > 3 || hook.join("").length > 24) blockStory();
  const claims = new Set<string>();
  const used = new Set<number>();
  for (const claim of afirmaciones) {
    const block = bloques.find(entry => entry.id === claim.bloque);
    const key = claim.bloque + claim.texto;
    if (!block?.texto.includes(claim.texto) || claims.has(key)) blockStory();
    claims.add(key);
    const publishers = new Set<string>();
    const domains = new Set<string>();
    for (const { indice, editor } of claim.fuentes) {
      const source = investigacion.fuentes[indice];
      if (!source?.aporte.trim() || !normalized(editor)) blockStory();
      publishers.add(normalized(editor));
      domains.add(publisher(source.url));
      used.add(indice);
    }
    if (publishers.size !== claim.fuentes.length || domains.size !== claim.fuentes.length) blockStory();
  }
  if (used.size !== investigacion.fuentes.length) blockStory();
  if (kind === "ficcion" && afirmaciones.length) blockStory();
  if (kind === "hechos" && (investigacion.simulada || !afirmaciones.length)) blockStory();
  return { ...review.data, gancho: bloques[0].id, desarrollo: bloques[1].id, cierre: bloques.at(-1)?.id };
}
