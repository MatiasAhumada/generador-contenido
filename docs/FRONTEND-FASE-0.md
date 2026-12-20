# Frontend, fase 0: línea base y datos de QA

Revisión: 1 de diciembre de 2026. Alcance: fase 0 de
[PLAN-FRONTEND-DELTA-AI-STUDIO.md](PLAN-FRONTEND-DELTA-AI-STUDIO.md).
Lista para revisión de la base; las fases 1 a 6 de ese plan todavía no se
implementaron. Los números de `test:phase6` y del fixture de fase 2 pertenecen
a las etapas anteriores del backend y no indican avance de este plan visual.

## Acceso y reproducción

URL de prueba: <http://127.0.0.1:3136/login>.
Biblioteca: <http://127.0.0.1:3136/studio>.
Editor de referencia: <http://127.0.0.1:3136/proyecto/demo>.

Desde `delta-ai-studio/`, con Node.js 22, pnpm 10.34.9, Python, PostgreSQL local,
Chrome y FFmpeg instalados:

```powershell
pnpm install --frozen-lockfile
pnpm qa:prepare
pnpm qa:dev
```

Conservar `.env` con la conexión de desarrollo. El usuario PostgreSQL necesita
permiso para crear la base local de QA. `qa:prepare` toma el host, puerto y
credenciales de esa conexión, exige loopback y cambia únicamente el nombre
de base para sus procesos a `delta_frontend_qa`. Aplica las migraciones
versionadas, genera e importa el fixture existente de fase 2 y agrega la
cuenta del estudio vacío con el hash de contraseña y los modelos vigentes.

La conexión original de `.env` apuntaba a `delta_studio`; el archivo se conservó.
La aplicación de QA usa autenticación, sesiones, CSRF y persistencia PostgreSQL
reales. Web y worker comparten `STUDIO_PROVIDER_MODE=fixture`, R2 vacío y una
configuración de proveedores sin credenciales. No se simula el login.

Los archivos privados quedan en `.local/frontend-qa/delta_frontend_qa/`, con
subdirectorios `fixture`, `media` y `exports`. El build de desarrollo queda en
`.next-fixture/delta_frontend_qa/`, separado de `pnpm check`. Next agregó a
`tsconfig.json` los directorios de tipos de ese build. Ambos árboles locales
de ejecución están ignorados por Git.

| Usuario sintético | Contraseña sintética | Datos iniciales |
| --- | --- | --- |
| `qa-empty` | `clave sintética vacío Nº0!` | Cero proyectos y cero estilos. |
| `Alice` | `clave sintética Nº1!` | Proyecto visible `Demo`, estilo `Estilo fixture`, un taller y un proyecto apartado. |
| `Bob` | `clave sintética Nº2!` | Otro estudio con su propio `Demo`, conservado del fixture original. |

`qa:prepare` se ejecutó dos veces: la segunda no aplicó migraciones pendientes,
reutilizó los cuatro proyectos importados y conservó el estudio vacío.
Repetir el comando conserva los datos de QA; no es un comando de reinicio.
Una importación con colisiones se detiene para revisión.

Para otra base limpia sin borrar la anterior:

```powershell
$env:QA_DATABASE_NAME = 'delta_frontend_qa_otro'
$env:QA_PORT = '3137'
pnpm qa:prepare
pnpm qa:dev
```

Usar esas mismas variables en la terminal de las pruebas. El nombre acepta
únicamente `delta_frontend_qa` o ese prefijo seguido de letras minúsculas,
números y guiones bajos. Para volver a la instancia inicial, quitar ambas
variables y arrancar otra vez. No iniciar dos servidores con el mismo puerto.

## Inventario por fase

| Fase del frontend | Pantallas y acciones existentes | Datos necesarios |
| --- | --- | --- |
| 0 | `/api/health`, `/login`, `/studio`, `/proyecto/demo`; entrar, salir, abrir destinos protegidos, recargar y volver atrás. | Base migrada, cuentas `qa-empty` y `Alice`. |
| 1 | `/login`, alias `/v2/login` y shell privado; formulario, mostrar contraseña, cambio de tema y logout. | Accesos válidos e inválidos; ambos temas y preferencia persistida. |
| 2 | `/studio` y `/papelera`; buscar, ordenar, crear, abrir, duplicar, apartar y restaurar proyectos. | Biblioteca vacía, `Demo`, proyecto apartado y proyectos creados para probar. |
| 3 | `/proyecto/[pid]`, parámetros `tab` y alias `/paso/[paso]`; Material, Guion, Voz, Imágenes y Montaje; guardar campos, versiones, referencias y presupuesto. | Proyecto de prueba, entradas válidas e inválidas y medios sintéticos válidos. |
| 4 | `/estilos`, `/estilo/estilo_fixture`, `/configuracion` y `/asistente`; usar o editar estilo, calidad, estado de credenciales y consultas. | Estilo importado, estudio sin estilos y respuestas fixture; sin claves reales. |
| 5 | `/trabajos`, `/trabajo/[tid]` y Montaje; generación, progreso, cancelación, reproducción y descarga temporal. | Worker fixture activo, FFmpeg, trabajos en distintos estados y archivos temporales. |
| 6 | Recorrido completo y rutas directas de las fases previas. | Base nueva, cuentas conocidas y origen configurado para la suite existente. |

El inventario incluye acciones identificadas en el código vigente; las
verificaciones ejecutadas se enumeran a continuación.

## QA en el navegador integrado del chat

| Caso ejecutado | Esperado y observado | Resultado |
| --- | --- | --- |
| Abrir `/api/health`. | `{"ok":true,"service":"delta-ai-studio","database":"up"}`; también se comprobó HTTP 200 desde terminal. | Pasa. |
| Abrir `/studio` sin sesión. | Redirección a `/login?next=%2Fstudio`. | Pasa. |
| Entrar con `qa-empty`. | Biblioteca con contador 0 y «Todavía no hay proyectos». | Pasa. |
| Cambiar a claro, entrar y recargar. | El tema claro y la sesión se conservan; la biblioteca sigue vacía. | Pasa. |
| Cambiar a oscuro y salir. | Vuelve al login; conserva oscuro. | Pasa. |
| Abrir `/proyecto/demo` sin sesión y entrar con Alice. | Login conserva `next`; después abre el editor de `Demo` con «Una idea de Alice» y brief de 30 s. | Pasa. |
| Volver a Proyectos desde el editor. | Aparece `Demo` en la biblioteca. | Pasa. |
| Abrir Estilos y su detalle; usar Atrás. | Catálogo con `Estilo fixture`, formulario de ajustes y regreso al catálogo. | Pasa con demora inicial, registrada debajo. |
| Abrir Ajustes. | Calidad Media y proveedores sin credenciales configuradas. | Pasa; falta explicitar el modo fixture en esa pantalla en fase 4. |
| Salir desde el área privada. | Vuelve a `/login`. | Pasa. |
| Capturar login, biblioteca y editor en ambos temas. | Capturas guardadas con el estado existente, sin cambios visuales de fase 1. | Pasa. |

Se probaron viewports configurados de 390 × 844, 768 × 1024 y 1440 × 900.
Además, login se revisó a 320 × 740. La lectura DOM confirmó ancho de contenido
igual al viewport en login a 320, biblioteca vacía a 390, editor a 390 y
biblioteca a 768; la suite complementó la comprobación de overflow a 375,
768 y 1440. Las capturas de página completa pueden ser más altas que el
viewport y descontar el ancho de la barra de desplazamiento del navegador.

La consulta de logs de la pestaña integrada devolvió cero errores y warnings.
La inspección de solicitudes se complementó con el registro del servidor:
login/logout 200 y redirecciones protegidas 307. La suite comprobó también
ausencia de errores JavaScript en su navegador Chrome.

No se ejecutó una auditoría exhaustiva de contraste, lectores de pantalla,
zoom, teclado, movimiento reducido o de todos los errores y estados del
editor. Esos casos siguen dentro del QA de las fases que modifican cada UI.

## Suite existente y verificaciones

En otra terminal, desde `delta-ai-studio/`:

```powershell
pnpm qa:browser
pnpm check
```

`qa:browser` configura `STUDIO_BROWSER_TEST_ORIGIN` con el origen de QA y
ejecuta exactamente `pruebas/fase6/studio.test.ts`. Usa Chrome mediante
Puppeteer como complemento del recorrido interactivo anterior.

- `pnpm qa:browser`: **1 prueba aprobada, 0 fallidas, 0 omitidas**, 72,5 s.
- Verificó login, temas, creación de proyecto, guardado de material, referencia
  cargada, estilo visual, cancelación, segunda generación, SSE, exportación
  MP4 con HTTP 206 y firma `ftyp`, alias de Voz, asistente fixture, lista de
  trabajos, traslado a papelera, restauración y protección tras logout.
- Verificó que `/api/salud` informara `simulado: true` y worker saludable.
- Consulta posterior de PostgreSQL: un trabajo cancelado y dos terminados,
  todos con `payload.providerMode=fixture`. `qa-empty` conserva cero proyectos.
- La suite dejó en Alice un proyecto adicional `Recorrido de estudio …`,
  restaurado y con exportación sintética; `Demo` sigue disponible como base.
- `pnpm check`: **salida 0**; ESLint, generación de tipos, TypeScript y build
  completados. El build emitió los dos warnings preexistentes detallados abajo.
- `git diff --check`: sin errores de whitespace. Git informó su conversión
  habitual de LF a CRLF para los JSON.

## Hallazgos y pendientes antes de la fase 1

1. **Identidad visual actual.** Continúan Manrope/DM Sans, el PNG anterior y
   el botón «Cambiar tema». La fase 1 debe aplicar Plus Jakarta Sans/Inter,
   tokens de `DESIGN.md`, el `logo.png` provisto y el Switch «Modo oscuro».
   El sistema y el logo entregados se leyeron como referencias; sus rutas
   originales están fuera del repositorio. Los SHA-256 del logo provisto y
   `public/studio-media/delta.png` son diferentes.
2. **Fixture legado sin imágenes utilizables.** El importador omitió imágenes
   históricas y reportó referencias faltantes y unidades por regenerar:
   `HISTORICAL_IMAGE_IGNORED`, `MISSING_REFERENCE` e
   `IMAGE_REGENERATION_REQUIRED`. No hubo errores ni colisiones. El estilo
   existe, pero no trae una miniatura ni un moodboard utilizables. Para QA
   visual posterior hay que cargar referencias sintéticas válidas; la suite
   ya comprobó esa carga y una generación completa nueva.
3. **Warnings de build existentes.** Turbopack informó «Dynamic filesystem
   access causes tracing of the whole project» en
   `src/server/providers/codex.ts:55` (`spawn`) y `:110` (`realpath`). El build
   termina con salida 0. La fase 0 los registra sin cambiar el proveedor real.
4. **Arranque y navegación en desarrollo.** Next detectó sistema de archivos
   lento en E:. Las primeras aperturas de salud y biblioteca excedieron el
   plazo de navegación de la herramienta integrada, pero una lectura posterior
   mostró las respuestas correctas. La primera navegación cliente a Estilos
   no se completó dentro de 15 s; el acceso directo funcionó y después se
   comprobaron el detalle, Atrás y Ajustes con navegación cliente. No se
   atribuye la demora a un defecto funcional sin una reproducción adicional.
5. **Aviso de SQLite.** Node 22 avisa que `node:sqlite` es experimental al
   ejecutar el importador existente; PostgreSQL sigue siendo la persistencia
   de la aplicación. Prisma también mostró un aviso informativo de actualización;
   no se cambió la versión instalada.

No quedaron bloqueos de arranque, login o persistencia para comenzar la fase 1.
La URL quedó funcionando con web y worker en modo fixture. Si se detienen
los procesos locales, `pnpm qa:dev` vuelve a arrancarlos con el mismo entorno.

## Evidencia de la base actual

Todas las capturas siguientes proceden del navegador integrado del chat.

| Pantalla | Claro | Oscuro |
| --- | --- | --- |
| Login móvil | [Captura](evidencia/frontend-fase0/login-movil-claro.jpg) | [Captura](evidencia/frontend-fase0/login-movil-oscuro.jpg) |
| Login escritorio | [Captura](evidencia/frontend-fase0/login-escritorio-claro.jpg) | [Captura](evidencia/frontend-fase0/login-escritorio-oscuro.jpg) |
| Biblioteca vacía móvil | [Captura](evidencia/frontend-fase0/biblioteca-vacia-movil-claro.jpg) | [Captura](evidencia/frontend-fase0/biblioteca-vacia-movil-oscuro.jpg) |
| Biblioteca móvil | [Captura](evidencia/frontend-fase0/biblioteca-movil-claro.jpg) | [Captura](evidencia/frontend-fase0/biblioteca-movil-oscuro.jpg) |
| Biblioteca escritorio | [Captura](evidencia/frontend-fase0/biblioteca-escritorio-claro.jpg) | [Captura](evidencia/frontend-fase0/biblioteca-escritorio-oscuro.jpg) |
| Editor móvil | [Captura](evidencia/frontend-fase0/editor-movil-claro.jpg) | [Captura](evidencia/frontend-fase0/editor-movil-oscuro.jpg) |
| Editor escritorio | [Captura](evidencia/frontend-fase0/editor-escritorio-claro.jpg) | [Captura](evidencia/frontend-fase0/editor-escritorio-oscuro.jpg) |

También: [login a 320 px](evidencia/frontend-fase0/login-320-claro.jpg),
[biblioteca en tablet](evidencia/frontend-fase0/biblioteca-tablet-claro.jpg) y
[estilos en móvil](evidencia/frontend-fase0/estilos-movil-oscuro.jpg).
