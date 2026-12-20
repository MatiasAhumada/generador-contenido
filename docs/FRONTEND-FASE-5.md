# Frontend, fase 5: trabajos y entrega simulada

Fecha: 1 de diciembre de 2026. Alcance: fase 5 del
[plan de frontend](PLAN-FRONTEND-DELTA-AI-STUDIO.md).

## Probar la entrega

URL: <http://127.0.0.1:3136/trabajos>.
Proyecto principal: <http://127.0.0.1:3136/proyecto/estreno_de_barrio_fase_5?tab=montaje>.
Usuario `qa-delivery`, contraseña sintética `clave sintética entregas Nº5!`.

El entorno mantiene autenticación, CSRF, aislamiento por estudio y
persistencia reales sobre PostgreSQL local `delta_frontend_qa`. Web y worker
usan proveedores de IA simulados, medios locales y la exportación temporal
existente. El MP4 se monta efectivamente en el worker. No se modificaron
`.env`, el esquema ni las credenciales reales.

Desde `delta-ai-studio/`, para preparar y arrancar en desarrollo:

```powershell
pnpm qa:prepare
pnpm qa:prepare:phase2
pnpm qa:dev
```

Con web y worker activos, en otra terminal:

```powershell
pnpm qa:prepare:phase4
pnpm qa:prepare:phase5
pnpm qa:browser
```

La preparación conserva los datos y ediciones existentes. Fase 5 agrega
una cuenta y cinco proyectos propios de QA: estreno, ausencia de video,
exportación vencida, fallo de guion y revisión. Genera una exportación
real mediante la cola y adelanta su vencimiento exclusivamente en la base
de QA. El fallo se produce en el worker al reescribir un bloque inexistente.
El estado de revisión es un registro controlado de fixture, sin una llamada
incierta a un proveedor real. Los identificadores están en
`.local/frontend-qa/delta_frontend_qa/fase5-fixture.json`.

Para revisar el build, detené antes la instancia del mismo puerto:

```powershell
pnpm check
pnpm qa:start
```

Para observar con más tiempo los estados de producción, podés usar en la
terminal de arranque:

```powershell
$env:QA_FIXTURE_DELAY_MS = '3000'
pnpm qa:start
```

Ese ajuste afecta únicamente la demora del proveedor simulado y admite de
0 a 20000 ms. El valor predeterminado de QA sigue siendo 750 ms.
Los requisitos de instalación y cuentas previas están en la
[fase 0](FRONTEND-FASE-0.md).

## Cambios implementados

- Lista de trabajos con nombre del proyecto, tipo de producción, fecha,
  mensaje, estado y progreso observado. Filtros Todos/En curso mediante
  Tabs compartidos, actualización automática y acción manual con feedback.
  Se distinguen biblioteca vacía y ausencia de trabajos activos.
- Detalle con el mismo encabezado, Cards y tokens del estudio. Los estados
  En cola, En ejecución, Listo, Error, Cancelado y Requiere revisión tienen
  texto y acciones propias. La UI identifica el modo simulado del trabajo
  a partir de su payload persistido.
- Suscripción a los eventos existentes, consulta periódica de respaldo,
  feedback de reconexión y reintento de lecturas. El progreso conserva su
  nombre accesible y representa el valor observado del backend. El estado
  terminal permanece visible aunque la generación termine rápido.
- Cancelación sobre la API vigente, con bloqueo del envío repetido,
  confirmación visible de solicitud y resultado terminal del worker.
- Los trabajos terminados abren el resultado en Montaje. La descarga
  procede de la exportación activa del proyecto; el detalle no reutiliza
  enlaces históricos que podrían haber vencido o sido reemplazados.
- Montaje con reproducción, descarga temporal y fecha/hora de vencimiento.
  La UI retira el reproductor y la descarga cuando vence el plazo recibido.
  Ante un fallo de carga ofrece reintentar o preparar un nuevo montaje;
  ante ausencia o vencimiento ofrece generar mediante el diálogo existente.
  Esa acción muestra la estimación y requiere iniciar la generación.
- Loading y error con reintento propios de lista y detalle. Se reutilizaron
  shell, logo, tokens, tipografías, formularios, componentes y mecanismos de
  error de las fases anteriores. No se agregaron dependencias ni endpoints.

## Recorrido para revisión

1. Entrar con `qa-delivery` y abrir Estreno de barrio · Fase 5.
2. Pedir Generar video, revisar el diálogo e iniciar. Abrir Ver trabajo,
   recargar durante la ejecución y comprobar el progreso. Cancelar un trabajo.
3. Volver al proyecto y generar nuevamente. Esperar Listo, abrir resultado,
   reproducir el video y descargar el MP4.
4. Abrir Sin exportación y Entrega vencida en Montaje para comprobar las
   acciones correspondientes sin enlaces de descarga inválidos.
5. Abrir los trabajos de Recuperación del guion y Revisión de producción.
   Revisar el mensaje y el regreso al proyecto antes de volver a generar.
6. Alternar claro/oscuro, Todos/En curso y Actualizar. Revisar también la
   cuenta `qa-empty` para la lista sin trabajos.

## Verificación y evidencia

| Caso en el navegador integrado | Resultado observado |
| --- | --- |
| Cola | En cola, 0 %, persistido al recargar y al volver desde la lista filtrada. |
| Ejecución y recarga | Brief al 13 %, guion al 25 % y montaje al 83–84 %, con progreso accesible y mensajes del backend. |
| Cancelación | Solicitud visible y botón bloqueado; el worker confirmó Trabajo cancelado al 25 %. El estado permaneció al volver. |
| Generación posterior | Una segunda generación del mismo proyecto llegó a Listo, 100 %, y abrió Montaje desde Abrir resultado. |
| Reproducción | MP4 de 1080 × 1920 y duración observada de 9,4 s. Se reprodujo hasta el final y se revisó un fotograma con teclado. |
| Descarga | Archivo recibido desde el enlace temporal de Montaje: 339794 bytes. Se conservó una copia de la descarga y su huella SHA-256. |
| Ausencia y vencimiento | Sin exportación mostró El video está pendiente. El fixture vencido mostró La exportación venció, sin enlace de descarga, y ofreció Generar montaje. |
| Fallo recuperable | El trabajo de reescritura mostró el bloque inexistente. Desde Volver al proyecto se inició una generación válida que terminó Listo, 100 %. El fallo anterior sigue en el historial. |
| Revisión | Fixture Requiere revisión, 40 %, con aviso de revisar consumo antes de repetir y acceso al proyecto. |
| Vacíos y teclado | `qa-empty` mostró No hay trabajos y No hay trabajos en curso. Flechas del teclado cambiaron los filtros y conservaron el foco. |
| Temas y tamaños | Lista, detalle y Montaje en claro y oscuro. Se verificaron anchos de 320, 390, 768 y 1440 px, incluidos nombres extensos, sin overflow horizontal. |

La revisión detectó un indicador de carga que podía permanecer después de
que el video ya estuviera listo. Se corrigió leyendo el estado real del
elemento al conectarlo, además de escuchar sus eventos; esto cubre carga y
error anteriores a la hidratación. La reproducción completa con el indicador
apagado quedó registrada en [video.json](evidencia/frontend-fase5/video.json).
Se conserva la [medición previa al arreglo](evidencia/frontend-fase5/video-antes-correccion.json).

La [consola integrada](evidencia/frontend-fase5/consola.json) no registró
errores ni advertencias. Las URLs del recorrido están en
[recorrido.json](evidencia/frontend-fase5/recorrido.json).

| Comando | Resultado final |
| --- | --- |
| `pnpm check` | ESLint, TypeScript y build correctos; dos advertencias previas de Turbopack. |
| `pnpm qa:browser` | 3 pruebas aprobadas, 0 fallos, 0 omitidas; origen configurado, autenticación real y worker simulado activo. |
| `pnpm qa:prepare:phase5` | Preparación repetida después del QA conservando proyectos, trabajos y resultados existentes. |
| `ffprobe` sobre la descarga integrada | MP4 válido con video H.264, audio AAC, resolución 1080 × 1920 y duración 9,4 s. |

La suite ampliada conserva las regresiones anteriores y agrega ausencia,
vencimiento, error, revisión, recarga en curso, cancelación, resultado,
reproducción y entrega Range del MP4. Cambia el plazo de una exportación
propia de QA a cinco segundos para comprobar el vencimiento sin recargar,
el retiro del enlace y la generación de una nueva copia. También simula
HTTP 503 en las solicitudes del video, verifica el mensaje de carga fallida
y reintenta con éxito al restablecer el servicio. Este último fallo de red
se ejercitó en Puppeteer; el navegador integrado cubrió el fallo real de
reescritura y su recuperación mediante una nueva generación.

El registro de preparación está en
[prepare.txt](evidencia/frontend-fase5/prepare.txt).
Los resultados de compilación se conservan en
[check.txt](evidencia/frontend-fase5/check.txt) y los de la suite ampliada en
[suite-browser.txt](evidencia/frontend-fase5/suite-browser.txt).
Las mediciones del navegador integrado están en
[layout.json](evidencia/frontend-fase5/layout.json).

| Pantalla | Claro | Oscuro |
| --- | --- | --- |
| Montaje, escritorio | [Captura](evidencia/frontend-fase5/montaje-claro-escritorio.jpg) | [Captura](evidencia/frontend-fase5/montaje-oscuro-escritorio.jpg) |
| Montaje, móvil | [Captura](evidencia/frontend-fase5/montaje-claro-movil.jpg) | [Captura](evidencia/frontend-fase5/montaje-oscuro-movil.jpg) |
| Trabajo listo, escritorio | [Captura](evidencia/frontend-fase5/trabajo-listo-claro-escritorio.jpg) | [Captura](evidencia/frontend-fase5/trabajo-listo-oscuro-escritorio.jpg) |
| Lista, escritorio | [Captura](evidencia/frontend-fase5/trabajos-claro-escritorio.jpg) | [Captura](evidencia/frontend-fase5/trabajos-oscuro-escritorio.jpg) |
| Lista, móvil | [Captura](evidencia/frontend-fase5/trabajos-claro-movil.jpg) | [Captura](evidencia/frontend-fase5/trabajos-oscuro-movil.jpg) |
| Lista en curso, móvil | [Captura](evidencia/frontend-fase5/trabajos-en-curso-claro-movil.jpg) | [Captura](evidencia/frontend-fase5/trabajos-en-curso-oscuro-movil.jpg) |
| Lista, tablet | [Captura](evidencia/frontend-fase5/trabajos-claro-tablet.jpg) | [Captura](evidencia/frontend-fase5/trabajos-oscuro-tablet.jpg) |
| Exportación vencida, móvil | [Captura](evidencia/frontend-fase5/montaje-vencido-claro-movil.jpg) | [Captura](evidencia/frontend-fase5/montaje-vencido-oscuro-movil.jpg) |

También se guardaron la [cola](evidencia/frontend-fase5/trabajo-cola-oscuro-movil.jpg),
la [ejecución](evidencia/frontend-fase5/trabajo-ejecucion-oscuro-movil.jpg),
la [cancelación](evidencia/frontend-fase5/trabajo-cancelado-oscuro-movil.jpg),
el [fallo del worker](evidencia/frontend-fase5/trabajo-error-oscuro-movil.jpg),
su [recuperación](evidencia/frontend-fase5/trabajo-recuperacion-claro-movil.jpg),
la [revisión](evidencia/frontend-fase5/trabajo-revision-oscuro-movil.jpg)
y la [lista vacía](evidencia/frontend-fase5/trabajos-vacio-oscuro-movil.jpg).

[MP4 descargado desde el navegador integrado](evidencia/frontend-fase5/video-fixture.mp4),
[tamaño y huella](evidencia/frontend-fase5/descarga.json),
[inspección del contenedor y códecs](evidencia/frontend-fase5/video-codecs.json).
La exportación del servidor dura una hora; si vence al revisar la entrega,
usá Generar montaje para producir una nueva copia. La preparación de los
fixtures no regenera ni extiende una exportación que ya existía.

## Pendientes y límites

- Credenciales y modelos de IA reales quedan para una etapa posterior.
- El estado de revisión se verifica mediante un registro de fixture;
  no se provoca una operación incierta ni un cargo en un servicio real.
- No se verifican zoom nativo ni teclado virtual de un dispositivo físico;
  los tamaños móviles corresponden al viewport del navegador integrado.
- Persisten las dos advertencias previas de trazado dinámico de Turbopack
  en `src/server/providers/codex.ts`, líneas 55 y 110.

La fase 6 queda fuera de esta entrega. No se usaron Jira ni gstack.
