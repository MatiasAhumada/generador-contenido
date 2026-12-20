export const JOB_STEP_LABELS: Record<string, string> = { ingesta: "Material", brief: "Brief", guion: "Guion", voz: "Voz", revision_audio: "Revisión de audio", assets: "Imágenes", callouts: "Composición", render: "Montaje", asistente: "Asistente" };
export const JOB_WORK_LABELS: Record<string, string> = { pipeline: "Generación del video", step: "Generación por etapa", preview: "Muestra de voz", rewrite: "Reescritura", rerecord: "Regrabación", "voice-design": "Diseño de voz", "style-guide": "Guía de estilo", "catalog-design": "Catálogo visual", moodboard: "Moodboard", "visual-proposal": "Propuesta visual", assistant: "Consulta al asistente" };
export const JOB_STATUS_LABELS: Record<string, string> = { queued: "En cola", running: "En ejecución", succeeded: "Listo", failed: "Error", canceled: "Cancelado", review: "Requiere revisión" };
export const JOB_STATUS_HINTS: Record<string, string> = {
  queued: "El trabajo espera un lugar en la cola. Podés salir y volver a consultar su estado.",
  running: "La producción está en marcha. El progreso muestra las etapas confirmadas por el worker.",
  succeeded: "El trabajo terminó. Revisá el resultado en el proyecto.",
  failed: "Revisá los datos del proyecto y volvé a generar cuando estén corregidos.",
  canceled: "El trabajo se detuvo. Podés volver al proyecto para continuar.",
  review: "No se pudo confirmar una operación del proveedor. Revisá el trabajo y el consumo antes de repetir la generación.",
};
export const JOB_PROJECT_TABS: Record<string, string> = { ingesta: "material", brief: "material", guion: "guion", voz: "voz", revision_audio: "voz", assets: "imagenes", callouts: "montaje", render: "montaje" };
export const JOB_UI_TIMING = { detailPollMs: 5000, listPollMs: 4200, exportCheckMs: 60000 };
