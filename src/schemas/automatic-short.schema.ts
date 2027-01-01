import { z } from "zod";
import { shortPlanSchema } from "./short.schema";

const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);
export const cartoonCharacter = z.object({
  id: z.string().regex(/^P\d{3}$/), nombre: z.string().trim().min(1).max(50),
  piel: color, pelo: color, ropa: color, accesorio: z.enum(["ninguno", "anteojos", "gorro", "barba"]),
  altura: z.enum(["baja", "media", "alta"]),
}).strict();
const mobileScreenText = z.string().trim().min(1).max(12);
export const cartoonBeat = z.object({
  personaje: z.string().regex(/^P\d{3}$/).describe("Clave foránea: copiar exactamente un id ya declarado en direccion.personajes. Nunca inventar IDs ni usar nombres o posiciones del elenco."), lado: z.enum(["izquierda", "centro", "derecha"]),
  entrada: z.enum(["izquierda", "derecha", "presente"]),
  mirada: z.enum(["otro", "objeto", "frente"]),
  gesto: z.enum(["senalar", "sorpresa", "asentir", "hablar", "mostrar", "pensar", "sonreir"]),
  movil: mobileScreenText.nullish(),
}).strict();
const cameraInput = z.object({
  plano: z.enum(["abierto", "medio", "detalle"]),
  movimiento: z.enum(["fija", "acercar", "panear"]),
  foco: z.string().regex(/^(elenco|objeto|P\d{3})$/),
  inicio_s: z.number().min(0).max(4.8),
  fin_s: z.number().min(0.2).max(5),
  intensidad: z.number().min(0).max(0.18),
  motivo: z.string().trim().min(1).max(240),
}).strict();
const rhythmInput = z.object({
  anticipacion_s: z.number().min(0).max(2),
  accion_s: z.number().min(0.1).max(3),
  reaccion_s: z.number().min(0.2).max(4),
  cierre_s: z.number().min(0.3).max(5),
}).strict();
const sceneDirectionInput = z.object({
  utileria: z.enum(["agenda", "telefono", "caja", "documento", "pantalla", "ninguna"]),
  escenografia: z.array(z.object({
    elemento: z.enum(["espejo", "mostrador", "estante", "ventana", "puerta", "mesa", "planta", "reloj"]),
    lado: z.enum(["izquierda", "centro", "derecha"]),
  }).strict()).max(6),
  camara: cameraInput,
  ritmo: rhythmInput,
}).strict();
export const sceneDirection = sceneDirectionInput.extend({
  camara: cameraInput.superRefine((camera,ctx)=>{
    if(camera.fin_s<=camera.inicio_s)ctx.addIssue({code:"custom",path:["fin_s"],message:"CAMERA_TIME_ORDER"});
    if(camera.movimiento==="fija"?camera.intensidad!==0:camera.intensidad<=0)ctx.addIssue({code:"custom",path:["intensidad"],message:"CAMERA_INTENSITY"});
  }),
  ritmo: rhythmInput.refine(beat => beat.anticipacion_s < beat.accion_s && beat.accion_s < beat.reaccion_s && beat.reaccion_s < beat.cierre_s, "BEAT_TIME_ORDER"),
});
export const cartoonScene = z.object({
  id: z.string().regex(/^S\d{3}$/), lugar: z.string().trim().min(1).max(100),
  fondo: color, suelo: color, objeto: z.string().trim().min(1).max(60),
  estado_antes: z.string().trim().min(1).max(80), estado_despues: z.string().trim().min(1).max(80),
  accion: z.string().trim().min(1).max(400), reaccion: z.string().trim().min(1).max(300),
  elenco: z.array(cartoonBeat).max(8), cambio: z.enum(["aparece", "desaparece", "cambia", "se_mueve"]),
  corte: z.enum(["corte", "fundido"]), subtitulos: z.boolean(), direccion: sceneDirection.optional(),
}).strict();
export const cartoonDirection = z.object({
  version: z.literal(1), personajes: z.array(cartoonCharacter).max(8),
  escenas: z.array(cartoonScene).min(2).max(12),
}).strict().superRefine((direction,ctx) => {
  const ids=new Set<string>();
  direction.personajes.forEach((person,index)=>{if(ids.has(person.id))ctx.addIssue({code:"custom",path:["personajes",index,"id"],message:"DUPLICATE_CHARACTER_ID"});ids.add(person.id);});
  direction.escenas.forEach((scene,index)=>{
    if(scene.id!==`S${String(index+1).padStart(3,"0")}`)ctx.addIssue({code:"custom",path:["escenas",index,"id"],message:"SCENE_ID_ORDER"});
    scene.elenco.forEach((actor,actorIndex)=>{if(!ids.has(actor.personaje))ctx.addIssue({code:"custom",path:["escenas",index,"elenco",actorIndex,"personaje"],message:"CHARACTER_NOT_DEFINED",params:{reference:actor.personaje,declaredIds:[...ids].sort()}});});
    if(!scene.elenco.length&&scene.estado_antes===scene.estado_despues&&scene.cambio==="cambia")ctx.addIssue({code:"custom",path:["escenas",index,"cambio"],message:"OBJECT_CHANGE_MISSING"});
  });
});
const directedBeat = cartoonBeat.extend({ movil: mobileScreenText.nullable() });
const directedSceneInput = cartoonScene.extend({ elenco: z.array(directedBeat).max(8), direccion: sceneDirectionInput });
const directedDirectionInput = z.object({ version: z.literal(1), personajes: z.array(cartoonCharacter).max(8), escenas: z.array(directedSceneInput).min(2).max(12) }).strict();
export const principalVoice = z.object({genero:z.enum(["mujer","varon","no_definido"])}).strict().nullable();
// Historical scripts predate this metadata. New provider responses must include it.
export const automaticShortResponseInput = z.object({ guion: shortPlanSchema, direccion: directedDirectionInput, voz_principal:principalVoice.optional() }).strict();
const directedScene = cartoonScene.extend({ elenco: z.array(directedBeat).max(8), direccion: sceneDirection });
const directedDirection = z.object({ version: z.literal(1), personajes: z.array(cartoonCharacter).max(8), escenas: z.array(directedScene).min(2).max(12) }).strict()
  .superRefine((direction,ctx)=>{
    const structural=cartoonDirection.safeParse(direction);
    if(!structural.success)for(const issue of structural.error.issues)ctx.addIssue({...issue,path:issue.path});
    direction.escenas.forEach((scene,index)=>{
      const path=["escenas",index,"direccion"];
      const object=scene.direccion.utileria!=="ninguna"||scene.elenco.some(actor=>actor.movil);
      if(!scene.elenco.length&&!object)ctx.addIssue({code:"custom",path:[...path,"utileria"],message:"VISUAL_SUBJECT_MISSING"});
      const camera=scene.direccion.camara;
      if(camera.movimiento==="panear"&&!(scene.elenco.length===1&&scene.elenco.some(actor=>actor.personaje===camera.foco&&actor.lado!=="centro")))ctx.addIssue({code:"custom",path:[...path,"camara","movimiento"],message:"PAN_TARGET_UNAVAILABLE"});
      if(camera.foco==="elenco"?!scene.elenco.length:camera.foco==="objeto"?!object:!scene.elenco.some(actor=>actor.personaje===camera.foco))ctx.addIssue({code:"custom",path:[...path,"camara","foco"],message:"FOCUS_UNAVAILABLE"});
    });
  });
export const automaticShortResponse = z.object({ guion: shortPlanSchema, direccion: directedDirection, voz_principal:principalVoice.optional() }).strict();
export const automaticShortProviderResponse = automaticShortResponse.required({voz_principal:true});
export const cartoonAnimation = cartoonScene.extend({ personajes: z.array(cartoonCharacter), motor: z.enum(["three", "svg"]).optional(), arte: z.enum(["editorial", "caricatura"]).optional() }).strict();
export type CartoonAnimation = z.output<typeof cartoonAnimation>;
