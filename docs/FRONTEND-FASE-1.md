# Frontend, fase 1: identidad, tema y login

Fecha: 1 de diciembre de 2026. Implementación de la fase 1 de
[PLAN-FRONTEND-DELTA-AI-STUDIO.md](PLAN-FRONTEND-DELTA-AI-STUDIO.md).
Las fases siguientes quedan para sus propias entregas.

## Probar la entrega

URL: <http://127.0.0.1:3136/login>.
Web y worker siguen usando la base local `delta_frontend_qa` preparada en
[fase 0](FRONTEND-FASE-0.md), con autenticación y persistencia reales y
proveedores de IA simulados.

| Usuario sintético | Contraseña sintética | Biblioteca |
| --- | --- | --- |
| `qa-empty` | `clave sintética vacío Nº0!` | Vacía. |
| `Alice` | `clave sintética Nº1!` | `Demo`, estilo y proyectos creados por la regresión. |

Desde `delta-ai-studio/`, si hay que volver a arrancar:

```powershell
pnpm install --frozen-lockfile
pnpm qa:prepare
pnpm qa:dev
```

Con el servidor en marcha, en otra terminal:

```powershell
pnpm qa:browser
pnpm check
```

El acceso por contraseña sin usuario sigue permitido. Se probó tanto ese
modo con la contraseña de `qa-empty` como el acceso de Alice indicando usuario.
No se modificaron `.env`, la autenticación, CSRF, sesiones, permisos,
aislamiento por estudio ni los contratos del backend.

## Cambios implementados

- Plus Jakarta Sans para títulos e Inter para texto y controles, con archivos
  locales de Fontsource cargados mediante `next/font/local`. Se precargan los
  dos archivos latinos y se usan fallbacks con métricas ajustadas por Next.
  Las dependencias anteriores Manrope y DM Sans fueron reemplazadas.
- PNG entregado en `public/studio-media/delta-labs-logo.png`, compartido por
  login, shell y favicon. Conserva bytes, transparencia y proporción; no tiene
  pastilla ni fondo agregado. SHA-256 del original y de la copia:
  `2D528344BEFB3874178E47757FA1D056D1DBD98D4662F4DE7B7275BE0103F2BE`.
  El PNG anterior sigue disponible para la referencia que usa la suite.
- Tokens semánticos para superficies claras y carbón azulado, texto,
  bordes, campos, foco, acciones, selección y estados. Las primitivas de
  inputs, alertas y diálogos consumen esos tokens; los controles nativos
  conservan el `color-scheme` del tema. Se ajustaron radios a la escala de marca.
- Switch shadcn/Radix construido sobre la dependencia `radix-ui` existente,
  con el nombre accesible estable **Modo oscuro**: activado es oscuro,
  desactivado es claro. Lo comparten login, shell y Ajustes mediante un único
  proveedor `next-themes` en la raíz. Cada instancia tiene un ID de etiqueta
  distinto y ambas instancias de Ajustes se sincronizan.
- Se conserva oscuro como tema inicial sin preferencia y la preferencia
  existente en el almacenamiento del navegador. El Switch reserva su espacio
  durante la hidratación y usa un estado inicial coherente con el servidor.
- Login centrado en el acceso, con composición Card, Field e InputGroup,
  estados de envío, contraseña visible/oculta y validación Zod. Los errores
  de campo tienen descripción asociada y foco; los errores generales usan
  el manejo de errores y Alert existentes. Axios sigue siendo el cliente HTTP.
- El alias `/v2/login`, el destino `next`, la navegación posterior y las
  rutas protegidas se mantienen. La suite existente usa ahora la semántica
  `switch` y el nombre `Modo oscuro`, con casos adicionales del login.

Las primitivas se adaptaron al sistema local a partir de los componentes
consultados con el CLI oficial de shadcn, reutilizando `cn`, Input, Button,
CVA y Radix existentes. No se agregó otra biblioteca de UI.

## QA en el navegador integrado del chat

| Caso | Resultado observado |
| --- | --- |
| Login con campos vacíos. | Error «Ingresá tu contraseña.» junto al campo, `aria-invalid` y foco en Contraseña. Usuario sigue siendo opcional. |
| Contraseña incorrecta y reintento. | Error de credenciales junto a Contraseña; al editar se limpia y el acceso válido funciona. |
| Envío válido. | Se observa «Ingresando…» y controles deshabilitados; después abre el estudio. |
| Acceso sin usuario. | La contraseña de `qa-empty` abre su estudio vacío. |
| Acceso con usuario. | Alice llega a `Demo` desde el destino conservado en el alias de login. |
| Tab y Espacio en el Switch. | Tab desde la marca llega al Switch con foco visible; Espacio cambia a claro y actualiza el estado accesible. |
| Recarga del login y del estudio. | Conserva el tema y el estado del Switch. |
| Entrada y salida en ambos temas. | Conserva la preferencia al entrar, cambiar dentro del estudio y salir. |
| Dos Switch en Ajustes. | IDs distintos; al operar el de Apariencia los dos reflejan el mismo valor. |
| Acceso directo tras logout. | `/proyecto/demo` redirige a `/login?next=%2Fproyecto%2Fdemo`. |
| Alias `/v2/login`. | Conserva `next` y permite llegar al editor con credenciales válidas. |
| Diálogo Nuevo proyecto, claro y oscuro. | Superficie, overlay, campos y foco usan el tema; se cerró sin crear proyectos en `qa-empty`. |
| Logo en login y estudio. | Transparente, proporcional y apoyado sobre la superficie de ambos temas. |

Se revisó login en 320 × 740, 390 × 844, 768 × 1024 y 1440 × 900,
y las superficies privadas en móvil y escritorio. Las lecturas DOM no
mostraron overflow horizontal en los tamaños examinados. A 320 × 420,
Tab llevó el foco a «Entrar al estudio» y lo mantuvo dentro del viewport
(borde superior 258,5 px, inferior 306,5 px).

Se detectó un desajuste de hidratación en la primera iteración del Switch.
Se corrigió antes de la regresión final. Las recargas posteriores y la
consulta de consola del recorrido final devolvieron cero errores y warnings;
se conserva [el registro](evidencia/frontend-fase1/consola-qa.json).
La suite final también comprobó que no hubiera errores JavaScript.

## Contraste verificado

Ratios calculados mediante luminancia relativa de los tokens usados:

| Par | Claro | Oscuro |
| --- | --- | --- |
| Texto principal / Card | 17,18:1 | 13,94:1 |
| Texto secundario / Card | 9,37:1 | 8,12:1 |
| Texto blanco / botón primario | 5,99:1 | 5,31:1 |
| Error de campo / Card | 6,46:1 | 9,34:1 |
| Borde de input / Card | 3,64:1 | 3,99:1 |

Estos valores verifican los pares del login; no constituyen una auditoría
exhaustiva de todas las pantallas y estados de fases posteriores.

## Suite existente y verificaciones

- **`pnpm qa:browser`: aprobada.** 1 prueba, 0 fallidas, 0 omitidas; duración
  total 79,0 s. Además de la regresión completa, comprobó oscuro inicial sin
  preferencia, campos vacíos, credenciales incorrectas, foco en el error,
  teclado del Switch, persistencia al recargar y el alias de login.
- **Regresión de generación:** el mismo caso creó y guardó un proyecto,
  cargó una referencia, canceló una generación y completó otra con MP4
  autenticado por rango, SSE, asistente fixture, papelera y restauración.
- **`pnpm check`: salida 0.** ESLint, tipos de Next, TypeScript y build
  completados. Persisten los dos warnings de Codex inventariados en fase 0.
- **ESLint final de los archivos de fase 1:** sin hallazgos.
- **React Doctor:** se ejecutó como revisión complementaria. La corrida
  inicial amplia incluyó cambios históricos frente a `origin/main` y no
  representa este alcance. La corrida con `--scope changed --base dev`
  informó «No issues found» sobre diez archivos modificados rastreados.
  Las primitivas nuevas también se comprobaron con ESLint y TypeScript.
  La advertencia amplia sobre mantener `busy` fuera de `finally` se revisó:
  el envío se libera al fallar y se conserva bloqueado durante la navegación
  exitosa para evitar un segundo envío.
- **`git diff --check`:** sin errores de whitespace; Git conserva su aviso
  de normalización LF/CRLF en Windows.

## Advertencias y límites de esta entrega

1. Turbopack mantiene dos avisos preexistentes de tracing dinámico del proyecto
   en `src/server/providers/codex.ts:55` y `:110`. No impiden el build; no se
   modificó ese proveedor durante esta fase de frontend.
2. Al cerrar Chrome, Puppeteer/Windows imprimió cuatro mensajes de `taskkill`
   indicando que procesos secundarios ya no estaban activos. La suite terminó
   con salida 0 y todos los casos aprobados. Se comprobó que los PID indicados
   y el proceso padre ya no estaban activos.
3. Los atajos de zoom del navegador integrado no cambiaron su viewport.
   Se verificaron tamaños estrechos y altura reducida, pero **queda pendiente
   el zoom nativo del navegador y un teclado virtual de dispositivo real**.
   No se presentan esos dos casos como probados.
4. Los problemas de medios históricos del fixture descritos en fase 0 siguen
   vigentes. El flujo nuevo de generación de la suite usa referencias válidas
   y completó la entrega simulada.

La implementación de la fase 1 está lista para revisión con esos límites
de QA registrados. La fase 2 todavía no se implementó.

## Evidencia

Las 18 capturas proceden del navegador integrado del chat.

| Vista | Claro | Oscuro |
| --- | --- | --- |
| Login, 320 px | [Captura](evidencia/frontend-fase1/login-320-claro.jpg) | [Captura](evidencia/frontend-fase1/login-320-oscuro.jpg) |
| Login móvil, 390 px | [Captura](evidencia/frontend-fase1/login-movil-claro.jpg) | [Captura](evidencia/frontend-fase1/login-movil-oscuro.jpg) |
| Login tablet, 768 px | [Captura](evidencia/frontend-fase1/login-tablet-claro.jpg) | [Captura](evidencia/frontend-fase1/login-tablet-oscuro.jpg) |
| Login escritorio, 1440 px | [Captura](evidencia/frontend-fase1/login-escritorio-claro.jpg) | [Captura](evidencia/frontend-fase1/login-escritorio-oscuro.jpg) |
| Error de credenciales móvil | [Captura](evidencia/frontend-fase1/login-error-credenciales-claro.jpg) | [Captura](evidencia/frontend-fase1/login-error-credenciales-oscuro.jpg) |
| Estudio móvil | [Captura](evidencia/frontend-fase1/studio-movil-claro.jpg) | [Captura](evidencia/frontend-fase1/studio-movil-oscuro.jpg) |
| Estudio escritorio | [Captura](evidencia/frontend-fase1/studio-escritorio-claro.jpg) | [Captura](evidencia/frontend-fase1/studio-escritorio-oscuro.jpg) |
| Diálogo móvil | [Captura](evidencia/frontend-fase1/dialogo-movil-claro.jpg) | [Captura](evidencia/frontend-fase1/dialogo-movil-oscuro.jpg) |

También: [campo vacío](evidencia/frontend-fase1/login-error-vacio-claro.jpg)
y [altura reducida](evidencia/frontend-fase1/login-altura-reducida-claro.jpg).
