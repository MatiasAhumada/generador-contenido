# Voz y planos individuales — editorial-timeline-v2

## Evidencia del ascensor (sin modificar la tarjeta)

Trabajo inspeccionado: 356e6010-7dae-4052-bf16-9e9ffeccfac3. Voz/Revisión: 30 s, siete bloques, marcas guardadas con `estimadas=false`. Assets/Composición: seis ventanas fijas 0–5–10–15–20–25–30, todas con la misma referencia. Las recepciones de los clips confirman 720×1280, 5.041667 s, y movimiento. La imagen guardada se recuperó por medios privados y se inspeccionó: seis viñetas horizontales con frases incrustadas.

| Bloque | Voz real, s | Problema del plan anterior |
|---|---|---|
| B001 | 0–4.592 | Primer corte a 5 s, posterior al cambio de parlamento |
| B002 | 4.592–8.944 | Ventana 5–10 mezclaba acciones vecinas |
| B003 | 8.944–15.221 | Se repartía entre ventanas de cinco segundos |
| B004 | 15.221–19.633 | Quedaba mezclado en ventana de B003 |
| B005 | 19.633–22.821 | Entrega y pago con frontera distinta al clip |
| B006 | 22.821–25.167 | Comprobación del pago antes del remate |
| B007 | 25.167–30 | Último clip comenzaba a 25 e incluía dirección de dos bloques |

No es una medición exhaustiva de actuación por palabra ni una escucha editorial nueva. La evidencia confirma el error de correspondencia temporal del plan y la base común; no permite prometer que mover cortes antiguos resolverá toda la actuación.

## Implementación

- `editorial-timeline.ts` asigna un plano a cada parlamento mediante ID y tiempos de la voz vigente; conserva las marcas por palabra y su origen. No concatena acciones de bloques vecinos. Las pausas de cada parlamento pertenecen a su plano; el clip se retima completo, sin cortar diálogo.
- Las indicaciones de acción usan las primeras/últimas marcas del parlamento normalizadas al clip solicitado. El montaje usa la duración efectivamente verificada del clip (no presume 5 s), y corta en la línea de tiempo de voz. Los subtítulos siguen esas mismas marcas. Se guarda `linea-de-tiempo.json` como evidencia privada.
- `editorial_scene_frames` conserva una base distinta por plano, huella visual, revisión y aprobación. La lámina anterior se muestra solo como historia. Cada solicitud de imagen contiene una sola escena y sus actores; prohíbe collage, viñetas, cuadrículas, pantalla partida y subtítulos horneados. No requiere fotos subidas.
- Para continuidad puede utilizar un plano individual anterior aprobado con actores compartidos como referencia de diseño, nunca la lámina global. La cotización incluye esa entrada y exige soporte del proveedor. Cada salida sigue siendo otra imagen para su propia acción; no se acepta el mismo checksum como base repetida.
- La revisión visual usa Codex ya integrado. Solo un resultado `single` sin captions habilita aprobación. Collage, captions o revisión incierta bloquean animación. No se asume que 9:16 implique un plano único. Si la revisión no está disponible, el archivo queda conservado y se puede volver a revisar sin otra generación de imagen.
- Reservas, historial e idempotencia se conservan; las imágenes individuales también cuentan contra USD 1. No se reenvían intentos inciertos. Modelos/resolución/referencias se comprueban con la cotización vigente. Exports antiguos permanecen accesibles, sin migraciones ni sobreescrituras.

## Controles y límites

En el detalle, **Una base por plano** lista acción y tiempos; Cotizar → Generar → Revisar dibujo → Aprobar plano único. Actualizar bases solo recarga datos. Animar planos aprobados y montar exige todas las bases vigentes. Regenerar solo guion sigue separado; no es necesario para esta corrección temporal.

El ascensor tiene USD 0.9858 consumidos/comprometidos, con saldo USD 0.0142. La cotización anterior de una sola imagen ya era USD 0.018. Siete clips al precio anterior de USD 0.16 sumarían USD 1.12 antes de imágenes y voz. No corresponde relanzar ese plan con el tope actual. No se reducen escenas silenciosamente ni se elimina el gasto previo para hacerlo entrar.

Sin créditos se pueden verificar voz, marcas, cortes, artefactos y revisar/editar localmente el montaje existente. Un remontaje de esos clips no crea una base nueva ni elimina de forma fiable las viñetas/subtítulos ya horneados. No se ejecutó un remontaje nuevo sobre la tarjeta real; una corrección completa de sus bases/animaciones requiere material nuevo y presupuesto compatible.

## Pruebas

`node --import tsx --test pruebas/shorts/editorial-video.test.ts pruebas/shorts/editorial-timeline.test.ts pruebas/shorts/editorial-frame.test.ts`

Pruebas controladas: siete fronteras de tiempo como las observadas (inicio/pago/remate); una acción por bloque; hashes de base distintos; rechazo de lámina global, collage, captions y revisión incierta; servicio de generación con entradas por plano y referencias de continuidad reales de fixtures; aprobación bloqueada para collage; pipeline/worker con voz intacta hasta MP4 local de 30 s; reanudación sin duplicar solicitudes y presupuesto. La base de pruebas es desechable y no usa fotos reales ni proveedores facturables.

Tipos aprobados y lint focalizado sin errores (advertencias de img sin optimización en UI). La evaluación real de continuidad/actuación y el clasificador visual de Codex siguen sin probar con un proveedor real en esta ronda. La nueva UI no tuvo una ronda visual de navegador; los servicios detrás de esos controles sí se ejecutaron en la integración.
