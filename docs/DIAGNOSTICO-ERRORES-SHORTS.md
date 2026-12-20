# Diagnóstico de errores y carga del detalle

Corrección del 2 de diciembre de 2026. Se conserva la base y las conexiones
del estudio en <http://127.0.0.1:3000/shorts>.

El trabajo original `a1439b63-709f-4c25-988d-bea0e7041f0c` terminó en Guion
con `STAGE_FAILED`. No hay información suficiente para recuperar su causa.
No se atribuye a Codex, al formato del guion ni a otro componente. Esta
entrega mejora los errores futuros y la navegación de ese resultado fallido.

## Worker y guion

`queue.ts` conserva códigos de `StageFailure` y `ApiError`, distingue la
validación y registra en qué etapa y fase ocurrió el error: preparación,
ejecución o publicación del resultado. Los mensajes públicos provienen de
texto controlado por la aplicación; nunca de `error.message`, stdout,
stderr o el documento generado sin validar.

El paso de guion distingue el fallo del proveedor de la validación del
documento. Se conservan códigos como `CODEX_FAILED`, `CODEX_QUOTA` y
`CODEX_INVALID_RESPONSE`. Los nuevos códigos de validación son
`SHORT_PLAN_INVALID`, `SHORT_SCENES_INVALID`, `SHORT_SOURCES_INVALID` y
`SHORT_PROFILE_INVALID`. Una respuesta de producción no puede identificarse
como simulada para evitar el requisito de fuentes.

Cada error guarda una línea JSON privada en
`.local/job-diagnostics/<ID-del-trabajo>.jsonl`, y un registro estructurado
en stderr del worker. `STUDIO_DIAGNOSTIC_ROOT` admite una ruta absoluta
alternativa. El registro contiene ID, fecha, etapa, fase, código, categoría,
tipos de causas y metadatos permitidos como exit code y rutas de validación.
Puede incluir posiciones de código relativas a `src/`, solo en el registro
interno. No guarda mensajes originales, prompts, valores del documento,
respuestas del proveedor, tokens, stdout/stderr crudos ni rutas privadas
del sistema. Si falla la escritura privada, queda un aviso sanitizado en
stderr. No se agrega este diagnóstico a la API, SSE o al resultado público.

## Detalle del short

La carga tiene un error propio, separado del error de generación. Un fallo
de lectura deja de mostrar «Abriendo tu short…» y ofrece **Reintentar carga**.
Este botón solo vuelve a consultar el detalle; no encola otro trabajo.

Al reabrir el mismo ID siempre se inicia una nueva consulta. Se evita que
el polling de la lista cancele repetidamente una lectura de detalle en curso.
Las respuestas de solicitudes abortadas no pueden reemplazar el detalle
seleccionado. Un trabajo detenido muestra su etapa, mensaje, referencia y
enlaces **Revisar guion** y **Ver trabajo**, incluso si falla la carga del
proyecto. La última creación fallida se abre con **Revisar fallo**.

## Verificación

- `pnpm test:shorts:errors`: tres pruebas aprobadas. El worker se ejecuta con
  PostgreSQL temporal y un ejecutable de Codex de prueba. Reproduce estructura
  inválida, rechazo del proveedor y JSON inválido; completa ingesta y brief,
  falla en guion y verifica código, diagnóstico privado y ausencia de operaciones
  de voz/imágenes. La base temporal se elimina al terminar.
- La regresión React usa el hook y el componente de estados reales con una
  respuesta HTTP fallida controlada. Comprueba el error visible, el fin del
  spinner, el botón de recarga, la recuperación y dos reaperturas del mismo ID.
  Todas las solicitudes son GET del detalle. El renderer de pruebas emite su
  aviso de deprecación; no corresponde a la aplicación ni al navegador.
- `pnpm test:shorts`: siete pruebas existentes aprobadas, sin omisiones.
- `pnpm check`: lint, TypeScript y build aprobados. Build aislado para no
  sustituir la compilación usada por `pnpm dev`.
- Navegador integrado sobre el puerto 3000: abrir, cerrar y reabrir el short
  fallido; etapa Guion, mensaje y referencia visibles; ningún spinner permanente
  ni error de consola. Comprobado en claro y oscuro.
- Se abrió **Revisar guion → Generar etapa**. La comprobación previa mostró
  únicamente **Guion**. Se cerró con **Volver**, sin iniciar la generación.

Evidencia: [detalle oscuro](evidencia/errores-shorts/detalle-fallido-oscuro.jpg),
[detalle claro](evidencia/errores-shorts/detalle-fallido-claro.jpg) y
[prueba solo de guion preparada](evidencia/errores-shorts/solo-guion-preparado.jpg).

## Prueba real opcional, limitada al guion

1. En `/shorts`, abrir **Revisar fallo** y después **Revisar guion**.
2. En la pestaña Guion, usar **Generar etapa**, conservando las etapas
   pendientes. Antes de iniciar, comprobar que el listado solo diga **Guion**.
3. Si se decide ejecutar la prueba real, pulsar **Iniciar generación** en ese
   diálogo. No usar **Generar video** ni **Continuar generación**.
4. Si falla, correlacionar la referencia del trabajo con su JSONL privado y
   comprobar el código y la fase. No copiar prompts ni respuestas crudas.

Esta prueba real no se ejecutó. Tampoco se volvió a generar el short completo,
se llamó a Cartesia/OpenRouter ni se publicó contenido durante la corrección.
El error de carga controlado se verificó en la regresión React; no se interrumpió
la red del usuario ni se introdujo un fallo artificial en la API de desarrollo.

## Archivos de esta corrección

- Backend: `src/server/worker/queue.ts`, `src/server/pipeline/short-script.ts`,
  `src/server/domain/short.ts`, `src/server/providers/codex.ts`,
  `src/server/errors/job-errors.ts` y `src/server/errors/job-diagnostic.ts`.
- UI: `src/hooks/use-short-studio.ts`, `src/components/studio/short-studio.tsx`
  y `src/components/studio/short-detail-state.tsx`.
- Regresiones: `pruebas/shorts/worker-errors.test.ts`,
  `pruebas/shorts/fake-codex-errors.mjs` y `pruebas/shorts/detail-state.test.tsx`.
- Soporte: `package.json`, `pnpm-lock.yaml`, `.env.example`, README y este informe.

No se revirtieron los cambios previos del proyecto ni se modificaron los datos
del trabajo original para presentarlo como un error ya diagnosticado.
