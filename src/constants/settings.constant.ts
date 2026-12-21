export const STUDIO_PROVIDERS = [
  { id: "openrouter", name: "OpenRouter", description: "Imágenes, referencias visuales, voz y video." },
] as const;
export const IMAGE_QUALITY_OPTIONS = [{ value: "low", label: "Baja" }, { value: "medium", label: "Media" }, { value: "high", label: "Alta" }];
export const STYLE_RHYTHM_OPTIONS = [{ value: "inherit", label: "Conservar ritmo actual" }, { value: "muy_lento", label: "Muy lento" }, { value: "lento", label: "Lento" }, { value: "medio", label: "Medio" }, { value: "rapido", label: "Rápido" }, { value: "muy_rapido", label: "Muy rápido" }];
export const PROVIDER_CHECK_LABELS: Record<string, string> = { ok: "Disponible", sin_clave: "Sin configurar", credenciales: "Credencial rechazada", limitado: "Límite alcanzado", sin_respuesta: "Sin respuesta", almacen_no_disponible: "Almacén no disponible", sin_sesion: "Sin sesión", sin_configurar: "Sin configurar", no_disponible: "No disponible", error: "No se pudo comprobar" };
export const STYLE_LIMITS = { name: 120, note: 2000, guidance: 20000 };
export const STUDIO_CONTEXT_VALUE = "__studio__";
