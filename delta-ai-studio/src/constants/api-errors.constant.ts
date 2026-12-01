export const API_ERRORS = {
  validation: {
    status: 400,
    code: "INVALID_INPUT",
    message: "Los datos de la petición no son válidos.",
  },
  databaseUnavailable: {
    status: 503,
    code: "DATABASE_UNAVAILABLE",
    message: "La base de datos no está disponible.",
  },
  unexpected: {
    status: 500,
    code: "INTERNAL_ERROR",
    message: "No se pudo completar la operación.",
  },
} as const;
