# Costo final sin configuración

Actualización del 2 de diciembre de 2026, disponible en
<http://127.0.0.1:3000/shorts>.

Cartesia solo pide la API key. Ya no hay tarifa por carácter, validación de
tarifa pendiente ni requisito de precio en el servidor para crear el video
o sintetizar voz. Las conexiones necesarias siguen siendo Codex, Cartesia
y OpenRouter.

Se eliminaron el precio de imágenes del formulario inicial, los importes
de los diálogos por etapa y el formulario de presupuesto del editor.
El servidor tampoco bloquea por presupuesto: los límites históricos
guardados en la base quedan sin efecto, sin borrar datos ni migrar la DB.
Las rutas históricas de tarifas y presupuesto se conservan por
compatibilidad; sus valores no fijan los precios ni restringen la producción.

Cuando hay una exportación, el detalle del short muestra un único
**Costo final aproximado** debajo del video. El editor avanzado usa el mismo
componente. El total suma los consumos registrados del proyecto, incluidas
las regeneraciones. El registro por operación continúa internamente para
sumar y reutilizar resultados sin duplicarlos; no aparece un desglose de
precios por etapa en la interfaz.

## Referencias del cálculo

- Imágenes: se conserva el importe informado por OpenRouter; cuando no
  informa uno, se usa la referencia del modelo y resolución del proyecto.
- Voz: número de caracteres sintetizados por una referencia automática de
  USD 0.00005 por carácter. Se deriva de USD 5 / 100.000 créditos del plan
  Pro y la equivalencia publicada de un crédito por carácter de Sonic.
  No se identifica ni se cambia el plan del usuario desde la app.
- Codex usa la suscripción conectada; no se agrega una tarifa API inventada.
  La composición musical y el montaje se ejecutan localmente.

Fuentes verificadas el 2 de diciembre de 2026:
[precios de Cartesia](https://www.cartesia.ai/pricing/) y
[Seedream 5.0 Flash en OpenRouter](https://openrouter.ai/bytedance-seed/seedream-5-0-flash).
La referencia de Seedream del proyecto coincide con el precio publicado
desde USD 0.018 por imagen.

Es una aproximación de producción, no el saldo ni la factura de la cuenta.
El plan, créditos incluidos y consumo pueden cambiar el valor efectivo.
No se suman suscripciones mensuales, impuestos, almacenamiento o cómputo
del servidor. El texto del total informa estas exclusiones, sin pedir
configuración ni limitar la generación. En fixture se muestra explícitamente
un total simulado, separado de los cargos reales.

## QA

- `pnpm test:shorts`: siete pruebas aprobadas, ninguna omitida. Una cuenta
  con las tres conexiones listas ya no necesita tarifa.
- `pnpm test:costs`: integración aprobada con PostgreSQL temporal. Aplica
  las migraciones SQL versionadas en una base nueva y la elimina al terminar.
  No modifica la base del usuario ni realiza solicitudes de generación.
- La integración crea un proyecto sin tarifas, le asigna presupuesto
  histórico cero y comprueba que se encola. Registra voz e imagen con
  confirmaciones sintéticas: USD 0.0375 + USD 0.021 = USD 0.0585.
  Comprueba que la factura de imagen sustituye su referencia, que reutilizar
  voz no duplica el registro, que el consumo simulado no se suma al real
  y que otro estudio no puede leer el total.
- Las operaciones con respuesta incierta conservan la revisión existente;
  el control de recuperación no es un límite monetario.
- `pnpm check`: lint, TypeScript y build de producción. Build aislado en
  `.next-fixture/landing-review`, sin sustituir la compilación de desarrollo.
- Navegador integrado del chat sobre el puerto 3000: modal de Cartesia con
  un único campo, validación de clave vacía, cierre y temas claro/oscuro;
  landing sin precio por imágenes ni importe por etapa. Cero errores de
  consola. Se conservaron las conexiones del usuario.

Evidencia del modal sin tarifa:
[oscuro](evidencia/costo-final/cartesia-oscuro.jpg) y
[claro](evidencia/costo-final/cartesia-claro.jpg).

La cuenta aún no tiene un video generado y falta la conexión de Cartesia.
El total se verificó en la integración del servidor; su presentación junto
a un video real requiere completar esa conexión y generar el primer short.
No se introdujo contenido sintético en los proyectos del usuario para el QA.
