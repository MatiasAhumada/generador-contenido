import type { CodexModel, ConnectionSetup, GenerationChoice } from "@/interfaces/connection.interface";
import { ApiError } from "@/server/errors/api-error";

export function completeShortSetup(state: Omit<ConnectionSetup, "listo" | "pendientes">, encryptedKeys = false, requireOpenRouter = true, requireCartesia = true): ConnectionSetup {
  const missing = [];
  if (!state.codex.conectado) missing.push({ id: "codex", nombre: "Conectar tu cuenta de ChatGPT con Codex" });
  if (requireCartesia && !state.cartesia) missing.push({ id: "cartesia", nombre: "Guardar la clave de Cartesia" });
  if (requireOpenRouter && !state.openrouter) missing.push({ id: "openrouter", nombre: "Guardar la clave de OpenRouter" });
  if (!state.almacen && !state.simulado && (!state.cartesia || (requireOpenRouter && !state.openrouter) || encryptedKeys)) missing.push({ id: "almacen", nombre: "Configurar STUDIO_SECRET_KEY en el servidor para guardar y abrir claves cifradas" });
  if (state.codex.conectado && !state.codex.modelos.length) missing.push({ id: "modelos", nombre: "Actualizar el catálogo de modelos de Codex" });
  return { ...state, listo: !missing.length, pendientes: missing };
}

export function chooseShortModel(setup: ConnectionSetup, requested: Partial<GenerationChoice>): GenerationChoice {
  if (!setup.listo) throw new ApiError(409, "SHORT_SETUP_REQUIRED", `Antes de generar falta: ${setup.pendientes.map((entry) => entry.nombre).join("; ")}.`);
  const models = setup.codex.modelos;
  let model: CodexModel | undefined = models.find((entry) => entry.isDefault) ?? models[0];
  if (requested.modelo) model = models.find((entry) => entry.model === requested.modelo);
  if (!model) throw new ApiError(409, "CODEX_MODEL_UNAVAILABLE", "Elegí un modelo disponible en tu cuenta de Codex.");
  const effort = requested.esfuerzo ?? model.defaultReasoningEffort;
  if (!model.supportedReasoningEfforts.some((entry) => entry.reasoningEffort === effort)) throw new ApiError(400, "CODEX_EFFORT_UNAVAILABLE", "Ese esfuerzo no está disponible para el modelo elegido.");
  return { modelo: model.model, esfuerzo: effort };
}
