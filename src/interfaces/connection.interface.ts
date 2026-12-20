export interface GenerationChoice { modelo: string; esfuerzo: string }
export interface CodexModel {
  model: string; displayName: string; description: string; defaultReasoningEffort: string; isDefault: boolean;
  supportedReasoningEfforts: { reasoningEffort: string; description: string }[];
}
export interface CodexState {
  conectado: boolean; modelos: CodexModel[]; plan: string | null; error: string | null;
  login: { url: string | null; codigo: string; vence: string } | null;
}
export interface ConnectionSetup {
  simulado: boolean; listo: boolean; codex: CodexState; cartesia: boolean; openrouter: boolean;
  almacen: boolean; pendientes: { id: string; nombre: string }[];
}
export type ConnectionAction = { accion: "conectar" | "cancelar" | "desconectar" | "completar_simulacion" | "comprobar" }
  | { accion: "clave"; proveedor: "cartesia" | "openrouter"; clave: string };
