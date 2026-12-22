import type { ShortPlan } from "@/interfaces/short.interface";

function narration(idea: string) {
  if (/barber|turno/iu.test(idea)) return [
    "¡Mismo turno!",
    "Dos clientes llegan juntos a la barbería. Los dos muestran el mensaje de confirmación, los dos tienen una entrevista en media hora y queda una sola silla libre.",
    "El barbero abre la agenda. Descubre que los anotó en la misma casilla. Cuando intenta decidir quién llegó primero, los clientes se miran y empiezan a reírse.",
    "Uno necesitaba el corte para conseguir trabajo. El otro venía a entrevistar a un nuevo barbero. Le alcanza las tijeras, se sienta en la silla y le dice que empiece la prueba.",
  ];
  if (/taller/iu.test(idea)) return [
    "¡Está sonando!",
    "En el taller quedó un teléfono sin etiqueta. Cada tarde, a las cinco en punto, suena una alarma y la técnica deja de trabajar para apagarla.",
    "Hoy se le cae la funda. Debajo encuentra un número de serie y una foto de su propia mesa de trabajo, tomada desde la puerta del taller.",
    "Busca el número en las fichas viejas. Es el primer teléfono que reparó con su papá. La alarma todavía dice lo mismo que él le decía cada tarde. Cerrá un rato, vamos a tomar mate.",
  ];
  return [
    "¡No abras!",
    "Eso dice la carta que apareció en el teatro esta mañana. La acomodadora la guarda en una caja y decide esperar hasta que se vaya el último espectador.",
    "Termina la función. Desde la caja llega un aplauso diminuto. La acomodadora descubre una cinta con su nombre y una grabación de la primera obra que escribió de chica.",
    "En la carta hay una sola pregunta. ¿Cuándo estrenamos la segunda parte? Levanta la vista y encuentra a toda la compañía esperando en el escenario, con los libretos en la mano.",
  ];
}

export function fixtureNarration<Story extends { guion: ShortPlan }>(story: Story, idea: string, verified: boolean) {
  if (verified) {
    const lines = narration(idea);
    story.guion.bloques.forEach((block, index) => { block.texto = lines[index]; });
  }
  return story;
}
