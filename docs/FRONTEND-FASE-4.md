# Frontend, fase 4: estilos y configuración

Fecha: 1 de diciembre de 2026. Implementación de la fase 4 del
[plan de frontend](PLAN-FRONTEND-DELTA-AI-STUDIO.md).

## Probar la entrega

Abrí <http://127.0.0.1:3136/estilos> o el
[estilo Documental de barrio](http://127.0.0.1:3136/estilo/pb6f903dc4eb0bf).
Usuario `qa-style`, contraseña sintética `clave sintética estilos Nº4!`.

El [proyecto Historias del barrio · Fase 4](http://127.0.0.1:3136/proyecto/historias_del_barrio_fase_4?tab=imagenes)
se creó desde ese estilo en el navegador integrado. Conserva el idioma,
las indicaciones, tres referencias seleccionadas y la guía visual en
PostgreSQL. Su moodboard comparte el banco aprobado del taller.

La autenticación, CSRF, servicios y persistencia son reales. El entorno usa
la base local separada `delta_frontend_qa`, medios locales y proveedores de
IA simulados tanto en la web como en el worker. No se cambiaron `.env`, el
esquema ni los contratos de las APIs.

Desde `delta-ai-studio/`, para preparar y arrancar en desarrollo:

```powershell
pnpm qa:prepare
pnpm qa:prepare:phase2
pnpm qa:dev
```

Con web y worker activos, ejecutá en otra terminal:

```powershell
pnpm qa:prepare:phase4
pnpm qa:browser
pnpm test:frontend:phase4
```

La preparación de fase 4 requiere el worker para generar el moodboard de
fixture en una instalación nueva. Crea la cuenta `qa-style`, un taller,
dos estilos y tres PNG válidos; usa los servicios existentes para almacenar
las referencias, generar dos ejes y aprobar uno. Conserva las cuentas,
estilos y ediciones que ya existan. Se volvió a ejecutar después del QA sin
restablecer los cambios guardados.
[Resultado de preparación](evidencia/frontend-fase4/prepare.txt).

Los identificadores de los estilos se generan al prepararlos y pueden ser
distintos en otra base. Entrá por `/estilos` y abrí Documental de barrio.
El proyecto personalizado de este informe se creó durante el QA integrado.
Para una biblioteca vacía, usá `qa-empty` con
`clave sintética vacío Nº0!`; no crees estilos en esa cuenta.
Los requisitos de PostgreSQL, Node, Python y las cuentas originales están
en la [fase 0](FRONTEND-FASE-0.md).

Para revisar el build, detené antes la instancia que ocupe el mismo puerto:

```powershell
pnpm check
pnpm qa:start
```

## Cambios implementados

- Biblioteca de estilos con referencias reales, metadatos, fecha,
  reutilización y acceso al detalle. Incluye estado vacío y nombres de
  hasta 120 caracteres sin espacios.
- Detalle con edición de nombre, nota, idioma, ritmo e indicaciones;
  validación junto al campo, foco, bloqueo durante envío y feedback de
  guardado. Los errores conservan el formulario y permiten reintentar.
- Referencias guardadas y consulta del moodboard asociado, distinguiendo
  banco aprobado y propuestas por revisar. Se indican los proveedores
  simulados, la carga, el fallo recuperable y el moodboard pendiente.
- Creación de proyectos con el estilo seleccionado usando el diálogo y
  los servicios vigentes. Se corrigió el mapeo de referencias y guía hacia
  los parámetros de assets que consumen el editor y el generador; antes
  quedaban en un bloque anidado que esos consumidores no leían.
- Ajustes de apariencia y calidad inicial de imagen. Los proveedores
  muestran su configuración real y el resultado de su comprobación. En
  fixture no se solicitan credenciales; todas las comprobaciones se
  identifican como simuladas. Fuera de fixture se conserva la gestión de
  claves con validación y confirmación de retiro, reservada para pruebas
  posteriores con credenciales reales.
- Asistente con consulta validada, selector de contexto, historial
  persistido y respuesta del worker simulado. El selector admite nombres
  largos en móvil y se puede recorrer con teclado.
- Encabezados, Cards, Fields, Select y estados de carga/error con el shell,
  logo, tipografías y tokens de las fases anteriores. Loading con Skeleton
  y error con reintento propios de estilos, detalle, ajustes y asistente.
  No se agregaron dependencias.

## QA en el navegador integrado

| Caso | Resultado observado |
| --- | --- |
| Editar estilo | Nombre vacío rechazado con foco; nota, idioma, ritmo e indicaciones guardados y recuperados al recargar y volver al detalle. |
| Error al guardar | Bloqueo transitorio de la tabla de estilos en la base de QA: el formulario permaneció ocupado y luego mostró el error de conexión sin perder valores. Liberado el bloqueo, el reintento guardó correctamente. |
| Referencias y moodboard | Tres referencias válidas, un eje aprobado y una propuesta por revisar. Las cinco imágenes cargaron correctamente. |
| Reutilización | Proyecto creado desde el estilo a 320 px. Idioma `es-AR`, indicaciones, tres referencias seleccionadas y guía visual heredados; recargar conservó las referencias. |
| Biblioteca vacía | La cuenta `qa-empty` mostró Todavía no hay estilos y el enlace a proyectos. |
| Moodboard vacío | El estilo de nombre extenso mostró Moodboard pendiente. |
| Preferencia | Calidad Media guardada y recuperada tras recargar. |
| Proveedores | Codex Disponible/Simulado; Cartesia, OpenRouter, Jamendo y Freesound Sin configurar. Los cinco resultados indicaron Comprobación simulada. |
| Asistente | Consulta vacía rechazada con foco; consulta con contexto enviada al worker, respuesta simulada conservada al recargar la charla. |
| Navegación y temas | Menú móvil, enlaces y diálogo de reutilización operables. Los dos switches de Ajustes se sincronizan y el tema persiste entre rutas y sesiones. |
| Nombres extensos | Biblioteca y detalle con estilo de 120 caracteres; selector del asistente con 18 proyectos, incluida una opción sin espacios, recorrido con End/Escape a 320 px. |

Se revisaron anchos de 320, 390, 768 y 1440 px. Las mediciones detectaron
un desborde del encabezado de nombre extenso a 320 px; se corrigió
limitando el contenedor del título al ancho disponible y se agregó ese
caso a la suite. Las mediciones finales están en
[layout.json](evidencia/frontend-fase4/layout.json).
Se conservaron también las [mediciones previas a la corrección](evidencia/frontend-fase4/layout-antes-correccion.json).

La prueba manual del error usó exclusivamente un bloqueo temporal de la
base de QA, liberado con ROLLBACK y sin cambios de datos ni esquema.
El servicio registró `INTERNAL_ERROR` durante esa prueba controlada.
[Registro del bloqueo y su liberación](evidencia/frontend-fase4/save-error-probe.txt).
La [consola del navegador](evidencia/frontend-fase4/consola.json) no mostró
errores ni advertencias en el recorrido de esta fase.

## Verificación complementaria

| Comando | Resultado |
| --- | --- |
| `pnpm check` | ESLint, TypeScript y build correctos. |
| `pnpm qa:browser` | 2 pruebas aprobadas, 0 fallos, 0 omitidas; origen configurado y servidor/worker de QA activos. |
| `pnpm test:frontend:phase4` | 1 prueba aprobada, 0 fallos, 0 omitidas; comprueba que referencias, guía y calidad del estilo llegan al consumidor del generador y se conserva el idioma. |
| `pnpm qa:prepare:phase4` | Preparación repetida correctamente conservando los estilos existentes. |

[Check](evidencia/frontend-fase4/check.txt),
[suite de navegador](evidencia/frontend-fase4/suite-browser.txt),
[prueba del mapeo](evidencia/frontend-fase4/unit.txt).

La suite complementaria verifica edición y persistencia, creación desde
estilo, herencia visual y de idioma, detalle con nombre extenso, biblioteca
vacía, calidad, proveedores y asistente. También fuerza fallos HTTP 503 en
guardado de estilo, preferencia y comprobación de proveedores para verificar
el reintento. La regresión anterior de login, editor, carga, cancelación,
exportación y papelera permanece activa.

## Evidencia

| Pantalla | Claro | Oscuro |
| --- | --- | --- |
| Detalle, escritorio | [Captura](evidencia/frontend-fase4/estilo-claro-escritorio.jpg) | [Captura](evidencia/frontend-fase4/estilo-oscuro-escritorio.jpg) |
| Detalle, móvil | [Captura](evidencia/frontend-fase4/estilo-claro-movil.jpg) | [Captura](evidencia/frontend-fase4/estilo-oscuro-movil.jpg) |
| Biblioteca, móvil | [Captura](evidencia/frontend-fase4/biblioteca-claro-movil.jpg) | [Captura](evidencia/frontend-fase4/biblioteca-oscuro-movil.jpg) |
| Ajustes, escritorio | [Captura](evidencia/frontend-fase4/ajustes-claro-escritorio.jpg) | [Captura](evidencia/frontend-fase4/ajustes-oscuro-escritorio.jpg) |
| Ajustes, móvil | [Captura](evidencia/frontend-fase4/ajustes-claro-movil.jpg) | [Captura](evidencia/frontend-fase4/ajustes-oscuro-movil.jpg) |
| Asistente, escritorio | [Captura](evidencia/frontend-fase4/asistente-claro-escritorio.jpg) | [Captura](evidencia/frontend-fase4/asistente-oscuro-escritorio.jpg) |

También se guardaron la [biblioteca en tablet](evidencia/frontend-fase4/biblioteca-claro-tablet.jpg),
la [biblioteca vacía](evidencia/frontend-fase4/biblioteca-vacia-oscuro-movil.jpg),
el [nombre extenso en móvil](evidencia/frontend-fase4/estilo-nombre-extenso-movil.jpg),
el [error de guardado](evidencia/frontend-fase4/estilo-error-guardado.jpg),
el [diálogo de reutilización](evidencia/frontend-fase4/nuevo-desde-estilo-oscuro-movil.jpg),
el [selector extenso](evidencia/frontend-fase4/asistente-selector-extenso-movil.jpg)
y la [herencia del estilo](evidencia/frontend-fase4/herencia-estilo.json).

## Pendientes y límites

- Credenciales y modelos de IA reales quedan para después, según el plan.
  La gestión de claves fuera de fixture no se ejercitó con secretos reales.
- No se verificaron zoom nativo ni teclado virtual de un dispositivo físico;
  los tamaños móviles corresponden al viewport del navegador integrado.
- El build conserva las dos advertencias previas de trazado dinámico de
  Turbopack en `src/server/providers/codex.ts`, líneas 55 y 110.
- Las fronteras de error de las cuatro rutas están implementadas; el fallo
  manual de esta fase se comprobó sobre el guardado del estilo. La suite
  cubre además los fallos de preferencia y comprobación de proveedores.

La fase 5 no forma parte de esta entrega. No se usaron Jira ni gstack.
