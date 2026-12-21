export const qualityFloor = { valid: 12, accuracy: 12, hook: 10, coherence: 11 };
export const effortOrder = ["none", "minimal", "low", "medium", "high", "xhigh", "ultra"];

export const benchmarkIdeas = [
  { id: "F1", task: "guion", idea: "Una llave abre recuerdos una sola vez. La protagonista elige olvidar." },
  { id: "F2", task: "guion", idea: "Un tren sin pasajeros llega con una carta escrita mañana. Cerrá el misterio." },
  { id: "F3", task: "difícil", idea: "Dos hermanas intercambian sombras. Narrá en orden inverso y explicá la causa sin diálogo." },
  { id: "F4", task: "revisión", idea: "Corregí la contradicción de este cuento sin romper la regla. Un robot incapaz de mentir salva a su dueño diciendo una mentira." },
  { id: "C1", task: "guion", idea: "Explicá por qué vemos el relámpago antes de oír el trueno." },
  { id: "C2", task: "guion", idea: "Mostrá por qué el hielo flota en agua líquida usando la densidad." },
  { id: "C3", task: "difícil", idea: "Explicá estaciones opuestas en ambos hemisferios vinculando inclinación axial, ángulo de luz y duración del día." },
  { id: "C4", task: "revisión", idea: "Reescribí este error y explicá la causa real. Las fases lunares se deben a la sombra terrestre." },
  { id: "N1", task: "guion", idea: "Un puesto vende 10 cafés a 3 pesos, costo total 20. Diferenciá ingresos y ganancia." },
  { id: "N2", task: "guion", idea: "Mostrá cómo una venta rentable a crédito puede dejar al negocio sin efectivo hoy." },
  { id: "N3", task: "difícil", idea: "Compará vender 100 unidades a 10 con vender 120 a 9. Costo unitario 6 sin fijos. Explicá la paradoja de ingresos y ganancia." },
  { id: "N4", task: "revisión", idea: "Corregí este razonamiento. Compro a 80 y vendo a 100, mi margen sobre ventas es 25 %. Diferenciá recargo." },
] as const;
