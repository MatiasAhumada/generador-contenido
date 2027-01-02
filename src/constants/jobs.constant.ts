export const QUEUE_LOCK = "delta-ai-studio-jobs-v1";
export const ACTIVE_STATES = ["queued", "running"] as const;
export const MAX_RUNNING_JOBS = 4;
export const BUDGET_STOPS = ["DAILY_BUDGET_EXCEEDED", "SHORT_BUDGET_EXCEEDED"];
export const MAX_ATTEMPTS = 3;
export const DEFAULT_LEASE_MS = 30_000;
export const DEFAULT_HEARTBEAT_MS = 5_000;
export const DEFAULT_POLL_MS = 500;
export const SSE_HEARTBEAT_MS = 15_000;
export const SSE_POLL_MS = 350;
export const SSE_BATCH_SIZE = 100;
export const MAX_REQUEST_ID = 128;
export const SIGNAL_FOR_MESSAGES = {
  queued: "En espera", running: "Preparando el trabajo", canceled: "Trabajo cancelado",
  canceledRequested: "Cancelación solicitada", succeeded: "Trabajo listo",
  retry: "El trabajo vuelve a la cola", degraded: "El resultado de una llamada al proveedor requiere revisión",
  failed: "No se pudo completar el trabajo", exhausted: "Se agotaron los intentos del trabajo",
};
export const JOB_STATES_ES = {
  queued: "pendiente", running: "ejecutando", succeeded: "listo",
  failed: "error", canceled: "cancelado", review: "error",
} as const;
