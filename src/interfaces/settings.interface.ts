export type StudioProvider = "cartesia" | "openrouter" | "jamendo" | "freesound";
export type ProviderPresence = Record<StudioProvider, { puesta: boolean }>;
export interface ProviderCheck { proveedor: string; estado: string; simulado: boolean }
export interface StyleFields { id: string; name: string; note: string; language: string; guidance: string; rhythm: string }
export interface StyleMoodboardData { referencias: number; guia: string; aprobado: { eje: string; titulo: string; url: string }[]; propuesto: { eje: string; titulo: string; url: string }[] }
