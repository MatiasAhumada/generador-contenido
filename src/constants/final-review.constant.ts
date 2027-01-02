export const deliverySize = { width: 1080, height: 1920 };
export const reviewPolicy = {
  maxCorrections: 1, visualBudgetUsd: 0, maxShots: 60,
  thumbnailWidth: 180, thumbnailHeight: 320, columns: 4,
  silenceSeconds: 2, blackSeconds: 0.4, cutThreshold: 8,
  duplicateMeanDelta: 1.5, correctedFont: 25,
  report: "revision-final.json", message: "Necesita revisión audiovisual",
} as const;
