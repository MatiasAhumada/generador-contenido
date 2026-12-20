# Preview independiente, audio completo y costos sin tope fijo

Actualización del 3 de diciembre de 2026 (Buenos Aires). Sustituye las condiciones anteriores que exigían Guion válido para un fotograma y un tope fijo de OpenRouter de USD 0,60.

## Diagnóstico comprobado antes del cambio

Se leyeron los últimos trabajos y diagnósticos locales de la misma tarjeta, sin relanzarlos. El preview `ae2f8f0e-5000-4b47-a8a5-67366a6512d5` falló en Assets/run con `CODEX_SCHEMA_REJECTED`, salida CLI 1; el trabajo completo `38933910-223a-48c7-9119-2e0245ee9a91` registró el mismo código en Guion/run. La traza sanitizada del preview pasaba por `hybrid-direction.ts`: preparar una imagen dependía del director completo de Codex.

La inspección local del JSON Schema detectó `guion_huella` entre las propiedades de `castDirectionOutput`, pero fuera de `required`. Ese campo interno opcional se había introducido en el ajuste anterior y violaba el contrato estricto. Ahora queda únicamente en la dirección almacenada por el servidor, nunca en el esquema enviado a Codex. La regresión comprueba recursivamente que todos los objetos del esquema sean estrictos y todas sus propiedades estén requeridas. Los diagnósticos futuros distinguen `SCHEMA_REQUIRED_PROPERTIES`, sin conservar prompts, stdout, stderr ni secretos.

No se conservaba stderr crudo de los fallos históricos; el defecto del esquema se verificó localmente. No se ejecutó otra investigación ni Guion reales para comprobar aceptación posterior del proveedor.

## Preview por separado

Material → Elenco incluye escena S001–S006, acción editable/propuesta y selección de actores. S001 selecciona por defecto todo el elenco, incluidos Tomi y Mica en esta tarjeta. El servidor valida IDs, pertenencia al proyecto y referencias privadas. No usa Guion, no llama a Codex para dirigir ni analizar, no valida la configuración de Voz/Brief y no ejecuta voz, clips o montaje. Las imágenes originales normalizadas de los actores seleccionados se envían en el mismo orden que sus IDs, nombres y roles; las fichas existentes son contexto adicional opcional. Una ficha pendiente no sustituye la foto por un rig ni bloquea esta prueba aislada.

El trabajo sigue siendo efímero y del mismo proyecto; no modifica Guion, Voz, storyboard, versiones activas ni exportaciones. La acción y las huellas de las referencias quedan en el resultado. La operación se reutiliza cuando coinciden escena, acción, referencias y modelo/opciones. Las solicitudes con entrega incierta no se reenvían.

Se mantienen las validaciones de soporte real del proveedor: número de referencias, 9:16/1K y endpoint inequívoco. El precio puede ser desconocido: se muestra Sin estimación, sin imponer un presupuesto oculto ni asumir precio cero. Se prefiere el costo devuelto por el proveedor; si no lo devuelve, queda sin confirmación.

## Audio sin acortar el guion

Se retiraron las restricciones duras por cantidad de palabras y los rechazos `SHORT_NARRATION_TOO_LONG` por velocidad/slot. La forma del documento, IDs únicos, cantidad de escenas, cámara válida, texto no vacío y límites técnicos de carga/audio siguen validados.

La voz se sintetiza con el clon y el modelo existentes. Se mide PCM real de cada toma, se distribuye el tiempo total (30 s para seis escenas) proporcionalmente entre tomas y pausas, y se aplica atempo encadenado con factores de como máximo 2, preservando tono. No se usa atrim sobre la voz ni se copia parcialmente el cuerpo de audio. Se vuelve a medir la salida del filtro y se corrige el factor local si el redondeo de muestras excede el espacio. Solo se añade silencio hasta completar el tiempo asignado. Todas las marcas se recalculan; se conserva su origen real/estimado y se informa velocidad elevada sin pedir edición manual. Los bloques muy largos se sintetizan en fragmentos compatibles con Cartesia y luego se unen, sin cortar el texto.

Se corrigió también un error en el ensamblado que descartaba el resultado dirigido y volvía a ajustar la toma original. La línea de escenas usa ahora los tiempos reales de la voz; mantiene seis escenas en lugar de partir una toma larga en múltiples planos. Los clips de partida de 5 s se adaptan localmente al intervalo de su escena y no acortan el video final.

Los metadatos editoriales ausentes se recuperan en memoria a partir de los bloques guardados, sin reescribir la narración ni inventar fuentes. Si las frases de actuación no coinciden con el texto aprobado, se descarta solo esa segmentación editorial y se sintetiza el texto completo original. No se leen acotaciones.

Al continuar un short se conserva el guion activo y, si sus palabras, parámetros y duración coinciden, también la voz/revisión. Regenerar Guion explícitamente sigue disponible. El preflight real de esta tarjeta devuelve ahora únicamente `assets, callouts, render`, sin regenerar Guion ni Voz compatibles.

## Costos

Se quitó el límite fijo en repositorio/reservas, preflight de Assets, cotización de video y textos de UI. Las capacidades verificadas sin tarifa no se convierten en un bloqueo de presupuesto: se muestra estimación no disponible. El libro de operaciones, los IDs externos, polling, idempotencia y estados inciertos siguen activos. Continúan el máximo de dos clips iniciales y un reintento automático global; retirar el tope no habilita reintentos ilimitados. Saldo insuficiente, credencial rechazada y rate limit se informan con mensajes sanitizados.

Una consulta GET real al catálogo oficial (sin fotos, prompts ni generación) devolvió HTTP 200 para `bytedance-seed/seedream-5-0-flash`. El parser confirmó dos referencias, 9:16 y 1K con proveedor `seed`; la estimación de ese catálogo fue USD 0,018 por fotograma. Esto acredita metadata y cotización, no un cargo ni fidelidad visual. No se cambió el modelo configurado.

## Verificación ejecutada

```powershell
$env:STUDIO_CAST_INDEPENDENT_TEST = '1'
$env:STUDIO_CAST_RESUME_TEST = '1'
node --import tsx --test pruebas/shorts/short-timing.test.ts pruebas/shorts/cast-flow.test.ts pruebas/shorts/cast.test.ts pruebas/shorts/worker-revision.test.ts
Remove-Item Env:STUDIO_CAST_INDEPENDENT_TEST
Remove-Item Env:STUDIO_CAST_RESUME_TEST
```

Ocho pruebas focalizadas: esquema estricto de Codex, precio de video USD 1,51 sin bloqueo, reserva de USD 0,91 aceptada, preview con Guion inválido y dos referencias distintas, transporte byte a byte/IDs/roles, metadata recuperada sin cambiar texto, dirección/reanudación y worker vigente. El fixture de audio contiene seis tomas desiguales que suman 60 s: la salida mide exactamente 30 s, conserva las 330 palabras y sus marcas, informa velocidad alta y mantiene el tono sintético cerca de 220 Hz. Sin solicitud de voz real.

Typecheck y lint de los archivos afectados ejecutados. Navegador integrado del chat en puerto 3000: misma tarjeta → Material, acción editable visible, Tomi y Mica seleccionados y botón habilitado. No se pulsó sobre las fotos reales. El preview completo por HTTP se verificó con PostgreSQL temporal y proveedores simulados. No se hizo build ni render completo/pago.

El proceso de puerto 3000 y su worker se verificaron con PID y huella de fuentes. No se crearon trabajos reales nuevos: el último siguió siendo `ae2f8f0e-5000-4b47-a8a5-67366a6512d5`. La tarjeta, sus pasos/config/referencias permanecieron iguales; la única modificación observada en los datos fue el vencimiento normal de la exportación temporal a las 22:14 del 3 de diciembre. Antes del vencimiento se guardó una copia idéntica del MP4, sin sustituir ni regenerar el original:

`exports/preserved/La-ficha-que-salvo-el-arreglo-previo-21d0a8cb.mp4`

SHA-256: `01cd14090052aa5b9223d034e636d82ed60e04055a712fee54a902c2052d1e8c`.

## Prueba de Matías y Dot

1. Abrir `http://127.0.0.1:3000/shorts` → **La ficha que salvó el arreglo → Editar y regenerar → Material → Elenco**.
2. Elegir **S001**, dejar marcados **Tomi y Mica** y escribir, por ejemplo: “Mica señala el celular y Tomi mira dos bandejas de equipos iguales, sorprendido. Ambos juntos en el taller, con las caras, pelo, ropa y estilo de sus referencias; plano vertical sin texto.”
3. Pulsar **Previsualizar fotograma**. No hace falta abrir ni regenerar Guion o Voz. Se produce solo esa imagen, se muestran los actores y la estimación/costo si están disponibles. Este control real lo ejecutan Matías y Dot; no se ejecutó en esta entrega.
4. Para continuar el short, usar la misma tarjeta. El preflight conserva la narración y voz compatibles y reconstruye solo Imágenes → Composición → Montaje. No hay otro proyecto ni otra tarjeta.

Pendiente: fidelidad de rostros/peinado/estilo y actuación con los proveedores reales; aceptación de una nueva respuesta de Guion por Codex y escucha de voz real a velocidad alta. Los fixtures verifican estructura, transporte, duración y marcas; no demuestran actuación ni identidad visual real.

## Archivos principales

`src/schemas/hybrid.schema.ts`, `cast.schema.ts`, `short.schema.ts`, `voice-direction.schema.ts`; `src/server/pipeline/cast-frame.ts`, `short-audio.ts`, `audio.ts`, `short-metadata.ts`, `short-reuse.ts`, `run-stage.ts`, `short-script.ts`, `hybrid-direction.ts`, `motion-assets.ts`, `motion-render.ts`, `visual-plan.ts`, `hybrid-clip.ts`, `reference-frame.ts`; proveedores `reference-image.ts`, `openrouter-video.ts`, `openrouter.ts`, `codex-failure.ts`; `job.service.ts`, `hybrid.repository.ts`, diagnóstico; ruta `elenco/fotograma`; UI `cast-editor.tsx`, `hybrid-report.tsx`, `short-composer.tsx`, `editor-fields.tsx`; pruebas focalizadas de Shorts.
