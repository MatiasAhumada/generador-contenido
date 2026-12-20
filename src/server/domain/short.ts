import { asJsonObject } from "./json";
import { shortPlanSchema, shortProfileSchema } from "@/schemas/short.schema";
import { SHORT_SCENE_SECONDS, SHORT_STYLES } from "@/constants/shorts.constant";
import type { ShortPlan, ShortProfile } from "@/interfaces/short.interface";
import { StageFailure } from "@/server/errors/job-errors";

export function shortProfile(config: unknown) {
  return shortProfileSchema.safeParse(asJsonObject(config).shorts).data;
}

export function validateShortPlan(raw: unknown, profile: ShortProfile, requireResearch = false): ShortPlan {
  const parsed = shortPlanSchema.safeParse(raw);
  if (!parsed.success) throw new StageFailure("SHORT_PLAN_INVALID", "La respuesta no tiene el formato de guion esperado. Reintentá solo el guion desde la edición avanzada.", { cause: parsed.error });
  const plan = parsed.data;
  if (requireResearch) plan.investigacion.simulada = false;
  if (plan.bloques.length !== profile.duration / SHORT_SCENE_SECONDS || new Set(plan.bloques.map((block) => block.id)).size !== plan.bloques.length) {
    throw new StageFailure("SHORT_SCENES_INVALID", "El guion no respeta la cantidad de escenas del short. Reintentá solo el guion desde la edición avanzada.");
  }
  if (!plan.investigacion.simulada && plan.investigacion.fuentes.length < 2) throw new StageFailure("SHORT_SOURCES_INVALID", "La investigación necesita al menos dos fuentes consultadas. Reintentá solo el guion desde la edición avanzada.");
  return plan;
}

export function shortArtDirection(profile: ShortProfile): string {
  return SHORT_STYLES.find((style) => style.value === profile.style)?.direction ?? SHORT_STYLES[0].direction;
}

export function fixtureShortPlan(idea: string, profile: ShortProfile): ShortPlan {
  const count = profile.duration / SHORT_SCENE_SECONDS;
  const topic = idea.replace(/\s+/g, " ").slice(0, 120);
  const lines = [
    "Una pequeña pregunta puede cambiar nuestra manera de mirar el mundo.",
    "Esta historia empieza con una idea que merece una mirada diferente.",
    "Primero observamos el contexto y buscamos detalles que suelen pasar inadvertidos.",
    "Después conectamos esas pistas para explicar la idea con mayor claridad.",
    "Un ejemplo cotidiano ayuda a entender lo que parecía tan lejano.",
    "A veces lo más interesante aparece cuando cambiamos nuestra primera pregunta.",
    "Por eso conviene detenerse y comparar antes de sacar una conclusión.",
    "Cada detalle aporta una nueva perspectiva para seguir explorando esta historia.",
    "Mirar con curiosidad también significa reconocer lo que todavía no sabemos.",
    "La explicación se vuelve más útil cuando podemos contarla con sencillez.",
    "Ahora reunimos las piezas para volver a mirar el punto inicial.",
    "Guardá esta idea y descubrí qué otras preguntas te invita a hacer.",
  ];
  return { investigacion: { resumen: `Ensayo simulado sobre: ${topic}`, fuentes: [],
    avisos: ["El fixture no investiga internet. Este guion y su música son una demostración, sin afirmaciones verificadas sobre la idea."], simulada: true },
    bloques: Array.from({ length: count }, (_, index) => ({ id: `B${String(index + 1).padStart(3, "0")}`, texto: lines[index],
      direccion: `${shortArtDirection(profile)} Escena ${index + 1}: ${topic}. Sin letras ni marcas.`, camara: "acercar" })),
    publicacion: { titulo: topic.slice(0, 100), descripcion: "Demostración de short con proveedores simulados.", hashtags: ["#Shorts", "#TikTok"] },
    musica: { bpm: 96, notas: [48, 55, 60, 64], caracter: "Pulso suave y curioso, sin competir con la narración." } };
}
