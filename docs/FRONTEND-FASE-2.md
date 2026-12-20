# Frontend, fase 2: navegación, biblioteca y proyectos

Fecha: 1 de diciembre de 2026. Alcance de la fase 2 del
[plan de frontend](PLAN-FRONTEND-DELTA-AI-STUDIO.md). La reorganización del
editor de la fase 3 queda fuera de esta entrega.

## Probar la entrega

URL: <http://127.0.0.1:3136/login>.
Autenticación y persistencia reales sobre PostgreSQL local
`delta_frontend_qa`; proveedores de IA simulados y medios locales separados.
Se conservan el `.env` y la base habitual del proyecto.

| Usuario sintético | Contraseña sintética | Uso |
| --- | --- | --- |
| `qa-empty` | `clave sintética vacío Nº0!` | Biblioteca vacía, sin modificar durante esta fase. |
| `qa-cycle` | `clave sintética ciclo Nº2!` | Proyecto creado y restaurado durante el QA integrado. |
| `qa-library` | `clave sintética biblioteca Nº2!` | 18 proyectos, incluido un nombre de 120 caracteres sin espacios. |
| `Alice` | `clave sintética Nº1!` | Fixture original y recorrido automatizado. |

Preparación desde `delta-ai-studio/`:

```powershell
pnpm install --frozen-lockfile
pnpm qa:prepare
pnpm qa:prepare:phase2
pnpm qa:dev
```

La preparación de fase 2 es aditiva: no vacía estudios, no elimina proyectos
ni cambia contraseñas existentes. Para volver a ensayar el estado vacío,
usá `qa-empty`; los proyectos que crees quedan guardados.

También se puede revisar el build, como en la comprobación final de esta
entrega. Detené primero la instancia de desarrollo que use el mismo puerto:

```powershell
pnpm check
pnpm qa:start
```

`qa:start` sirve el build `.next` y arranca el worker con el mismo entorno de
QA que `qa:dev`. En otra terminal, con cualquiera de esos servidores activo:

```powershell
pnpm qa:browser
```

Ese comando configura el origen requerido por la suite; evita que el test
se omita por falta de `STUDIO_BROWSER_TEST_ORIGIN`. Las instrucciones
generales de instalación y fixture están en la [fase 0](FRONTEND-FASE-0.md).

## Implementación

- Navegación compartida desde una sola definición de destinos. Sidebar en
  escritorio y Sheet shadcn/Radix en móvil, con sección activa, cierre al
  navegar, Escape, contención de foco y retorno al activador. El menú incluye
  la cuenta y la salida de sesión, con errores visibles dentro del panel.
- Biblioteca centrada en los proyectos y una acción principal de creación.
  Cards completas como enlaces, búsqueda por nombre, orden reciente o
  alfabético, contador y estados vacío y sin coincidencias. Los nombres largos
  se ajustan al ancho y conservan el nombre completo accesible.
- Alta con Dialog, Fields y Select compartidos, validación Zod, errores por
  campo, foco en el primer error, estado de envío y reintento. Conserva las
  rutas de creación habituales y desde un estilo, mediante Axios.
- Estados `loading.tsx` y `error.tsx` propios para biblioteca y papelera:
  skeletons con nombre accesible y feedback de recuperación con Reintentar.
  El error boundary usa `retry`, según el Next 16.4.6 instalado.
- Confirmación de traslado con AlertDialog; la acción predeterminada de foco
  permite volver sin trasladar. La papelera muestra el resultado real del
  servicio, permite reintentar errores de restauración y actualiza sus datos
  desde el servidor. El proyecto restaurado tiene un enlace para abrirlo.
- Se aplican los tokens, el logo, Inter y Plus Jakarta Sans de la fase 1 a
  las nuevas superficies, overlays, selección y skeletons. Sin dependencias
  nuevas, cambios de esquema ni cambios en sesión, CSRF o permisos.

## QA integrado

Navegador integrado del chat, con cuentas y datos guardados en la base de QA:

| Caso | Resultado observado |
| --- | --- |
| Biblioteca vacía → alta | Se creó «Una historia de barrio · QA fase 2» desde un estudio vacío. |
| Validación | Nombre vacío y duración de 5 segundos rechazados; foco en el campo incorrecto. |
| Persistencia | Nombre, material, formato y duración conservados tras recargar el editor. |
| Apertura y vuelta | Biblioteca → proyecto → biblioteca → reapertura del mismo proyecto. |
| Papelera | Cancelar devolvió el foco a Mover a la papelera; confirmar apartó el proyecto. |
| Recuperación | Restaurar mostró éxito, vació la papelera y permitió abrir el proyecto y recargarlo. |
| Menú móvil | Tab inverso permaneció dentro del Sheet; Escape devolvió el foco a Abrir menú. Navegar a Papelera cerró el menú. |
| Biblioteca extensa | 18 proyectos, orden Nombre, búsqueda sin resultados, limpieza y búsqueda del nombre largo. |
| Destinos compartidos | Proyectos, Estilos, Trabajos, Asistente, Ajustes y Papelera abrieron sus rutas desde el Sheet. [Registro](evidencia/frontend-fase2/navegacion.json). |
| Fallo del listado | Se canceló exclusivamente la lectura de proyectos bloqueada por una transacción de QA. Apareció el error recuperable; Reintentar mostró Cargando proyectos y volvió a los 18 proyectos. La transacción terminó con ROLLBACK, sin cambios de filas ni esquema. |

Tamaños comprobados en el navegador integrado: biblioteca a 390 × 844,
768 × 1024 y 1440 × 1000, en ambos temas; nombre sin espacios, formulario y
confirmación a 320 × 740. El ancho del documento no superó el viewport.
El selector de formato permitió elegir Horizontal 16:9 a 320 px.
La revisión usó tamaños de viewport; no se presenta como prueba en dispositivos
físicos. Se restableció el tamaño normal del navegador al finalizar.

## Resultados y límites

- **`pnpm check`: aprobado, salida 0.** ESLint, generación de tipos,
  TypeScript y build de producción. Permanecen los dos avisos preexistentes
  de tracing dinámico de Turbopack en `src/server/providers/codex.ts:55` y
  `:110`.
- **`pnpm qa:browser`: aprobado, salida 0.** 1 test ejecutado, 1 aprobado,
  0 fallos, 0 omitidos; duración aproximada de 40 segundos.
  [Salida TAP](evidencia/frontend-fase2/suite-browser.txt).
  Incluye login, temas, foco del menú, alta inválida y válida, error HTTP 503
  controlado al crear y al restaurar, reintento, recarga, reapertura,
  confirmación cancelada y confirmada, restauración y rutas protegidas.
  Conserva el recorrido anterior de guardado, carga de referencia, cancelación,
  generación simulada, SSE y descarga parcial del MP4.
- **Consola integrada:** sin errores de hidratación. Se registró un único
  error React #441 durante el fallo de render provocado para probar el
  listado. Corresponde al mensaje de producción para un error de Server
  Components, según la [referencia oficial de React](https://react.dev/errors/441).
  El error fue contenido por la pantalla de recuperación y el reintento
  terminó correctamente. [Registro](evidencia/frontend-fase2/consola.json).
- **`git diff --check`: aprobado.** Solo avisos de normalización LF/CRLF
  de Git en Windows.

Durante la verificación se corrigieron el ancho comprimido del selector de
orden, el mensaje genérico del nombre vacío y la asignación tipada de
`NODE_ENV` del runner. La primera corrida sobre el servidor de desarrollo
agotó el tiempo de navegación; se separaron compilación y QA y se completó
la regresión sobre el build con el mismo backend y worker de fixture.

Pendientes de QA: zoom nativo y teclado virtual de dispositivo real,
ya registrados en fase 1. No se forzó por separado un error de render del
listado de papelera; sí se verificaron su estado vacío, datos, restauración
y el error de esa mutación con reintento. Los problemas de medios históricos
del fixture descritos en fase 0 siguen vigentes; la generación de la suite
usa referencias válidas y entregó su MP4.

La fase 2 está lista para revisión con estos límites registrados.

## Evidencia del navegador integrado

| Vista | Claro | Oscuro |
| --- | --- | --- |
| Biblioteca vacía, 390 px | [Captura](evidencia/frontend-fase2/biblioteca-vacia-movil-claro.jpg) | [Captura](evidencia/frontend-fase2/biblioteca-vacia-movil-oscuro.jpg) |
| Biblioteca con 18 proyectos, 390 px | [Captura](evidencia/frontend-fase2/biblioteca-movil-claro.jpg) | [Captura](evidencia/frontend-fase2/biblioteca-movil-oscuro.jpg) |
| Biblioteca, 768 px | [Captura](evidencia/frontend-fase2/biblioteca-tablet-claro.jpg) | [Captura](evidencia/frontend-fase2/biblioteca-tablet-oscuro.jpg) |
| Biblioteca, 1440 px | [Captura](evidencia/frontend-fase2/biblioteca-desktop-claro.jpg) | [Captura](evidencia/frontend-fase2/biblioteca-desktop-oscuro.jpg) |
| Menú, 390 px | [Captura](evidencia/frontend-fase2/menu-movil-claro.jpg) | [Captura](evidencia/frontend-fase2/menu-movil-oscuro.jpg) |
| Alta inválida, 320 px | [Captura](evidencia/frontend-fase2/alta-invalida-320-claro.jpg) | [Captura](evidencia/frontend-fase2/alta-invalida-320-oscuro.jpg) |
| Confirmación, 320 px | [Captura](evidencia/frontend-fase2/confirmacion-papelera-320-claro.jpg) | [Captura](evidencia/frontend-fase2/confirmacion-papelera-320-oscuro.jpg) |
| Papelera con proyecto, 390 px | [Captura](evidencia/frontend-fase2/papelera-movil-claro.jpg) | [Captura](evidencia/frontend-fase2/papelera-movil-oscuro.jpg) |
| Error del listado, 390 px | [Captura](evidencia/frontend-fase2/listado-fallo-movil-claro.jpg) | [Captura](evidencia/frontend-fase2/listado-fallo-movil-oscuro.jpg) |

También: [nombre de 120 caracteres](evidencia/frontend-fase2/nombre-extenso-320-oscuro.jpg),
[búsqueda sin resultados](evidencia/frontend-fase2/busqueda-vacia-movil-oscuro.jpg),
[restauración confirmada](evidencia/frontend-fase2/restauracion-movil-oscuro.jpg)
y [listado recuperado](evidencia/frontend-fase2/listado-recuperado-movil-claro.jpg).
