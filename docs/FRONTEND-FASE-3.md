# Frontend, fase 3: editor mobile first

Fecha: 1 de diciembre de 2026. Implementación de la fase 3 del
[plan de frontend](PLAN-FRONTEND-DELTA-AI-STUDIO.md).

## Probar la entrega

URL del proyecto usado en el navegador integrado:
<http://127.0.0.1:3136/proyecto/el_taller_de_las_bicis_fase_3?tab=guion>.

Usuario `qa-cycle`, contraseña sintética `clave sintética ciclo Nº2!`.
El proyecto «El taller de las bicis · Fase 3» contiene material, brief,
indicaciones de guion, un bloque editado, voz, referencia visual y composición
guardados en PostgreSQL. Mantiene los medios de su generación de prueba;
el editor indica cuándo corresponden a una versión anterior.

Se conservan autenticación, CSRF y persistencia reales sobre la base local
separada `delta_frontend_qa`. Web y worker usan proveedores de IA simulados y
almacenamiento local de QA. No se modificaron `.env`, esquema, permisos ni
contratos de las APIs.

Desde `delta-ai-studio/`, para volver a arrancar en desarrollo:

```powershell
pnpm qa:prepare
pnpm qa:prepare:phase2
pnpm qa:dev
```

Para revisar el build, detené antes la instancia que ocupe el mismo puerto:

```powershell
pnpm check
pnpm qa:start
```

Con el servidor y worker activos, en otra terminal:

```powershell
pnpm qa:browser
```

La preparación conserva los datos existentes. En una instalación nueva,
creá el proyecto desde la interfaz y completá los campos; el proyecto
personalizado de este informe se creó durante el recorrido integrado.
Las cuentas originales y los requisitos están en la [fase 0](FRONTEND-FASE-0.md).

## Cambios implementados

- Secciones Material, Guion, Voz, Imágenes y Montaje mediante Tabs compartidos,
  con iconos y etiquetas legibles a 320 px. La pestaña queda en `?tab=`;
  recarga, historial y alias `/paso/voz` mantienen su destino.
- Composición vertical en móvil y tablet, ampliada a contenido y ajustes
  lado a lado en escritorio. Escenas, narración y video preceden a sus
  controles. Las etapas, versiones y consumo se consultan desde un panel
  desplegable, dejando espacio al trabajo principal.
- Cards, Fields, Select, Checkbox, Slider y Collapsible sobre las primitivas
  shadcn/Radix del proyecto. Se mantienen los tokens y la identidad de marca.
  Los selectores muestran su opción inicial desde el render del servidor.
- Validación Zod con errores asociados, foco en el campo incorrecto,
  bloqueo durante envío y feedback junto al formulario. Los errores HTTP
  siguen pasando por Axios y el manejo centralizado existente.
- Edición manual y guardado individual de bloques usando los parámetros de
  guion vigentes. El texto guardado se recupera al recargar y se utiliza en
  la generación posterior. Reescribir con IA conserva su acción explícita.
- Voz con catálogo real del modo fixture, velocidad, muestra y narración;
  referencias con validación de formato y tamaño, selección, guía y escenas;
  montaje con previsualización, subtítulos, transiciones y banda sonora.
- Estado del backend visible en la etapa activa y avisos cuando la narración,
  las escenas o el video corresponden a una versión anterior. Guardar ajustes
  y navegar no inicia generación. La UI y el diálogo de generación identifican
  a los proveedores simulados.
- Loading con Skeleton y error recuperable propios del editor; las lecturas
  de referencias, escenas y moodboard también conservan feedback de carga y
  recuperación. No se agregaron dependencias.

## Recorrido integrado

| Caso | Resultado observado |
| --- | --- |
| Material y brief | Título y texto guardados. Duración de 5 segundos rechazada con foco en el campo; duración válida e indicaciones conservadas tras recargar. |
| Guion | Indicaciones guardadas, bloque generado por el fixture y luego editado manualmente; el nuevo texto persistió al recargar. |
| Voz | Catálogo consultado, voz `voz-fixture` y velocidad Lenta guardadas y recuperadas. Se inició reproducción del audio con teclado. |
| Imágenes | Archivo incompatible rechazado; PNG válido cargado, seleccionado y guardado con su guía. Se revisaron dos escenas producidas por el worker. |
| Requisito previo | Con una referencia, el moodboard explicó el mínimo de tres y mantuvo deshabilitada la generación de ejes. |
| Montaje | Tamaño 38 y transición Fundido conservados. Volumen modificado con teclado y recuperado tras recargar. |
| Medios | El MP4 sintético cargó a 1080 × 1920, inició reproducción y llegó al final. El audio y el video no reportaron errores de decodificación. |
| Pestañas | Flecha derecha cambió Material → Guion y actualizó la URL; recargar conservó la sección. |
| Historial y alias | Material → Voz → Atrás volvió a Material. `/paso/voz` abrió `?tab=voz` con la pestaña seleccionada. Se evitó duplicar entradas cuando Radix notifica dos veces la misma selección. |
| Cambios pendientes de generar | Editar el bloque dejó los recursos posteriores Por actualizar, con avisos junto a la previsualización. |
| Error de carga | Una lectura de proyectos cancelada de forma controlada mostró el error propio del editor. Reintentar mostró Cargando proyecto y recuperó el bloque guardado, conservando `?tab=guion`. |

Se revisaron las cinco secciones a 320 × 740, 390 × 844, 768 × 1024 y
1440 × 1000; el documento no superó el ancho del viewport.
[Mediciones](evidencia/frontend-fase3/layout.json).
Las capturas de móvil y escritorio incluyen ambas paletas. Se comprobó el
diálogo de generación y un error de composición a 320 px en el navegador
integrado. Los estados sin guion, voz y video se revisaron también sobre el
proyecto previo «Una historia de barrio · QA fase 2», del mismo estudio.

## Resultados

- **`pnpm check`: aprobado, salida 0.** ESLint, generación de tipos,
  TypeScript y build de producción. [Registro](evidencia/frontend-fase3/check.txt).
- **`pnpm qa:browser`: aprobado, salida 0.** 1 test ejecutado, 1 aprobado,
  0 fallos y 0 omitidos; duración aproximada de 59 segundos.
  [Salida TAP](evidencia/frontend-fase3/suite-browser.txt).
- La suite conserva la regresión anterior y agrega validación, guardado y
  recarga de las cinco secciones; error 503 al guardar brief y reintento;
  rechazo real del backend a un PNG con contenido inválido; selección de voz;
  volumen por teclado y persistencia; edición de un bloque; historial de
  pestañas; espera de carga y redirección del alias. Antes de generar,
  comprueba que guardar ajustes y navegar no haya creado trabajos.
- La generación, los eventos SSE y la descarga autenticada de MP4 por rango
  siguen incluidos en la suite. Las pruebas usan la base de QA y el worker
  simulado, sin omitir el test por falta de origen.
- **Consola integrada:** sin errores de hidratación. Se registró un único
  React #441 durante el fallo de render provocado; quedó contenido por el
  error boundary y el reintento recuperó el editor.
  [Consola](evidencia/frontend-fase3/consola.json).
- La comprobación de error usó un bloqueo transitorio y canceló solo las
  lecturas detenidas por ese bloqueo en `delta_frontend_qa`. Terminó con
  ROLLBACK, sin cambios en filas ni esquema.
  [Registro de la prueba](evidencia/frontend-fase3/error-probe.txt) y
  [estado de carga observado](evidencia/frontend-fase3/editor-recuperacion.txt).
- **`git diff --check`: aprobado.** `/api/health` y `/login` respondieron 200
  al cierre. Se restableció el tamaño normal del navegador y quedó abierto
  el proyecto de revisión. La entrega final se verificó sobre `qa:start`.

## Pendientes y límites

1. Permanecen los dos avisos preexistentes de tracing dinámico de Turbopack
   en `src/server/providers/codex.ts:55` y `:110`. No impiden el build.
2. Siguen pendientes el zoom nativo y el teclado virtual en un dispositivo
   físico, registrados en la fase 1. La revisión responsiva utilizó viewports
   del navegador integrado; no se presenta como prueba en teléfonos reales.
3. Los medios históricos del fixture conservan las limitaciones documentadas
   en fase 0. Este recorrido usa medios generados durante la prueba. El MP4
   es temporal y puede requerir otra generación explícita cuando venza.

La fase 3 está lista para revisión con estos límites. No se implementaron
las fases posteriores.

## Evidencia del navegador integrado

| Sección | Móvil claro | Móvil oscuro | Escritorio claro | Escritorio oscuro |
| --- | --- | --- | --- | --- |
| Material | [Captura](evidencia/frontend-fase3/material-movil-claro.jpg) | [Captura](evidencia/frontend-fase3/material-movil-oscuro.jpg) | [Captura](evidencia/frontend-fase3/material-desktop-claro.jpg) | [Captura](evidencia/frontend-fase3/material-desktop-oscuro.jpg) |
| Guion | [Captura](evidencia/frontend-fase3/guion-movil-claro.jpg) | [Captura](evidencia/frontend-fase3/guion-movil-oscuro.jpg) | [Captura](evidencia/frontend-fase3/guion-desktop-claro.jpg) | [Captura](evidencia/frontend-fase3/guion-desktop-oscuro.jpg) |
| Voz | [Captura](evidencia/frontend-fase3/voz-movil-claro.jpg) | [Captura](evidencia/frontend-fase3/voz-movil-oscuro.jpg) | [Captura](evidencia/frontend-fase3/voz-desktop-claro.jpg) | [Captura](evidencia/frontend-fase3/voz-desktop-oscuro.jpg) |
| Imágenes | [Captura](evidencia/frontend-fase3/imagenes-movil-claro.jpg) | [Captura](evidencia/frontend-fase3/imagenes-movil-oscuro.jpg) | [Captura](evidencia/frontend-fase3/imagenes-desktop-claro.jpg) | [Captura](evidencia/frontend-fase3/imagenes-desktop-oscuro.jpg) |
| Montaje | [Captura](evidencia/frontend-fase3/montaje-movil-claro.jpg) | [Captura](evidencia/frontend-fase3/montaje-movil-oscuro.jpg) | [Captura](evidencia/frontend-fase3/montaje-desktop-claro.jpg) | [Captura](evidencia/frontend-fase3/montaje-desktop-oscuro.jpg) |

También: [brief inválido](evidencia/frontend-fase3/brief-invalido-movil-oscuro.jpg),
[referencia rechazada](evidencia/frontend-fase3/referencia-rechazada-movil-oscuro.jpg)
y [requisito del moodboard](evidencia/frontend-fase3/moodboard-requisito-movil-claro.jpg).

| Caso adicional | Claro | Oscuro |
| --- | --- | --- |
| Imágenes, tablet | [Captura](evidencia/frontend-fase3/imagenes-tablet-claro.jpg) | [Captura](evidencia/frontend-fase3/imagenes-tablet-oscuro.jpg) |
| Montaje, tablet | [Captura](evidencia/frontend-fase3/montaje-tablet-claro.jpg) | [Captura](evidencia/frontend-fase3/montaje-tablet-oscuro.jpg) |
| Generación, 320 px | [Captura](evidencia/frontend-fase3/generacion-320-claro.jpg) | [Captura](evidencia/frontend-fase3/generacion-320-oscuro.jpg) |
| Guion pendiente, 320 px | [Captura](evidencia/frontend-fase3/guion-pendiente-320-claro.jpg) | [Captura](evidencia/frontend-fase3/guion-pendiente-320-oscuro.jpg) |
| Voz pendiente, 320 px | [Captura](evidencia/frontend-fase3/voz-pendiente-320-claro.jpg) | [Captura](evidencia/frontend-fase3/voz-pendiente-320-oscuro.jpg) |
| Video pendiente, 320 px | [Captura](evidencia/frontend-fase3/montaje-pendiente-320-claro.jpg) | [Captura](evidencia/frontend-fase3/montaje-pendiente-320-oscuro.jpg) |
| Error del editor | [Captura](evidencia/frontend-fase3/editor-error-movil-claro.jpg) | [Captura](evidencia/frontend-fase3/editor-error-movil-oscuro.jpg) |

También: [composición inválida a 320 px](evidencia/frontend-fase3/composicion-invalida-320-oscuro.jpg),
[banda sonora](evidencia/frontend-fase3/sonido-movil-claro.jpg) y
[editor recuperado](evidencia/frontend-fase3/editor-recuperado-movil-oscuro.jpg).
