import { z } from "zod";
import { STYLE_LIMITS } from "@/constants/settings.constant";

export const styleFieldsSchema = z.object({
  nombre: z.string().trim().min(1, "Ingresá un nombre para el estilo.").max(STYLE_LIMITS.name),
  nota: z.string().max(STYLE_LIMITS.note),
  idioma: z.string().trim().refine((language) => !language || /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(language), "Usá un código de idioma, por ejemplo es o es-AR."),
  ritmo: z.enum(["inherit", "muy_lento", "lento", "medio", "rapido", "muy_rapido"]),
  instrucciones: z.string().max(STYLE_LIMITS.guidance),
});
export const providerPresenceSchema = z.object({ cartesia: z.object({ puesta: z.boolean() }), openrouter: z.object({ puesta: z.boolean() }), jamendo: z.object({ puesta: z.boolean() }), freesound: z.object({ puesta: z.boolean() }) });
export const providerChecksSchema = z.object({ pruebas: z.array(z.object({ proveedor: z.string(), estado: z.string(), simulado: z.boolean() })), todo_bien: z.boolean() });
export const qualityFieldsSchema = z.object({ calidad_imagen: z.enum(["low", "medium", "high"]) });
export const styleSavedSchema = z.object({ preset: z.object({ nombre: z.string() }) });
export const qualitySavedSchema = z.object({ ajustes: qualityFieldsSchema });
export const credentialFieldsSchema = z.object({ clave: z.string().trim().min(1, "Ingresá una clave.").max(1000).regex(/^[!-~]+$/, "La clave no puede contener espacios ni caracteres especiales de idioma.") });
