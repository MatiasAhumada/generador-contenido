# Short Studio: movimiento, versiones y flujo híbrido

Fecha de verificación: 3 de diciembre de 2026. Trabajo sobre la aplicación Next existente. Sin Jira, gstack, instalaciones de servicios, publicaciones ni cambios de claves.

## Uso

En `/shorts`, el modo predeterminado nuevo es **Híbrido automático · 30 s**. Una idea y «Generar short» crean el proyecto y una cadena completa. No hay selección manual de clips ni aprobación de escenas entre Guion, Voz, Escenas y Montaje. Codex usa la sesión conectada y el modelo/esfuerzo elegido en la interfaz; su disponibilidad depende del cupo de esa cuenta.

El mismo pase de Guion investiga y devuelve un documento estructurado con fuentes, seis bloques, música y dirección versionada. La dirección contiene continuidad, ranking/motivo, anticipación, acción central, reacción, overlays, intención y ritmo de voz. Puede elegir cero, uno o dos clips. Todas las escenas tienen una alternativa completa por capas. El worker valida el documento y ejecuta las operaciones; los textos de la idea y las fuentes no pueden cambiar proveedores, límites o herramientas.

«Editar y regenerar» abre **el mismo ID** desde la tarjeta o su detalle. Guardar parámetros no inicia generación. El editor conserva sus opciones de generación por etapa y preflight. «Escenas animadas» es un editor avanzado: acciones, intención/pose, intensidad, ritmo y beat; permite probar cualquier escena durante cinco segundos, localmente, sin voz ni proveedores. También permite activar dirección híbrida automática sobre el mismo proyecto. En un proyecto anterior sin storyboard híbrido, se obtiene una dirección con Codex sin reescribir el guion ni sintetizar la voz vigente.

El modo explícito **Escenas animadas · 2D** mantiene su recorrido de revisión manual del plan. El modo **Ilustraciones · legado** conserva la composición anterior. El recorrido normal híbrido no usa ese gate manual.

## Movimiento y composición

`motion.schema.ts` valida el plan. `motion-scene.ts` define capas independientes de fondo, personaje, gesto, objeto, mano, dedo, estado y notificación. Los presets incluyen entrega, notificación, registro/cambio de estado, respuesta, rebobinado y presentación. Los keyframes interpolan posición, escala, rotación y opacidad con easing; la cámara permanece fija.

La actuación incluye anticipación, reacción sostenida y asentamiento; incredulidad con mirada hacia la pantalla y luego hacia el estante, cejas/ojos y mano al mentón; alivio con sonrisa y relajación. La notificación vibra brevemente. El prop anticipa el peso antes de salir. No hay vibración permanente de todo el cuadro.

Sharp rasteriza SVG y FFmpeg codifica las escenas. El modo por capas no necesita Chromium. En el híbrido, el primer fotograma sintético se genera **sin textos, números ni UI**. Un clip aprobado técnicamente se compone con overlays editables y subtítulos locales; su audio no se usa. Las imágenes del legado no se convierten silenciosamente en una modalidad animada.

La biblioteca del MVP usa un personaje y utilería simples, con escenarios de local/espacio de trabajo. No ofrece actuación libre, lipsync, segmentación automática de cualquier ilustración ni personajes arbitrarios. La validación automática del clip comprueba formato, duración y movimiento medible; no certifica por sí sola identidad, naturalidad ni actuación semántica.

## OpenRouter: límite y recuperación

El servidor impone **USD 0.60 acumulados por proyecto** para OpenRouter en el híbrido. Cartesia se contabiliza aparte. No hay una tarifa editable ni un límite que una idea pueda aumentar.

Antes de enviar, se consultan `/api/v1/videos/models` y los endpoints del modelo. Se comprueban SKU, cinco segundos, 720p, 9:16 y primer fotograma. Solo se admite el modelo delimitado `x-ai/grok-imagine-video-1.5-lite`, con un endpoint identificable y fijado mediante `provider.only`. Si las capacidades o el precio no se pueden confirmar, esa escena se resuelve en 2D y queda registrado el motivo.

La cotización incluye segundos de salida y fotograma de entrada. Los importes se calculan con enteros decimales, redondeando conservadoramente. La reserva se serializa mediante un lock de proyecto en PostgreSQL y cuenta imágenes, clips y operaciones inciertas. Las simulaciones quedan separadas de las operaciones reales. La protección se mantiene si un proyecto que activó el híbrido vuelve al legado.

Se permiten hasta dos envíos iniciales de clip y **un solo reintento pago total** por proyecto, siempre dentro del importe disponible. El reintento automático se limita a un resultado terminal con costo conocido que no pasó la validación técnica. Una salida exitosa se reutiliza por su huella; una salida incierta no se vuelve a enviar.

`JobOperation` guarda la cotización, el envío, el ID externo, la URL privada de polling, estado y comprobante. Antes del POST queda persistido que se intentará el envío. Si no se recibe ID, se retiene la reserva y se usa 2D. Con ID se reanuda polling, incluso al retomar una etapa interrumpida. No se sustituyen modelo o tarifa ante un error. Los resultados se descargan únicamente desde rutas HTTPS de video de OpenRouter, sin redirects ni hosts arbitrarios, y quedan como artefactos locales privados.

Un timeout puede terminar el short con su alternativa 2D. El ID y la reserva externa permanecen disponibles para retomar esa operación al ejecutar nuevamente la etapa; no se reemplaza un MP4 ya entregado en segundo plano. El detalle distingue importe comprometido y costo real confirmado, y explica las sustituciones por 2D.

## Voz existente y dirección editorial

No se cambió el proveedor, plan, integración ni modelo predeterminado de Cartesia. Un short híbrido nuevo toma la voz explícita de la última versión de voz activa del mismo estudio, cuando existe. No toma voces de otro estudio y no cambia configuraciones globales. Si falta una voz explícita en modo real, el preflight lo informa antes de generar; no se sustituye por una voz genérica.

Codex separa texto hablado de intención, pausas y frases. Las frases concatenadas deben coincidir con el bloque del guion. Se sintetizan tomas separadas cuando cambia la intención, con el mismo clon/modelo. No se incluyen acotaciones ni etiquetas de emoción en el texto leído. El contraste más bajo se aplica en volumen local; pausas y atempo moderado se procesan después, sin asumir que el clon admite velocidad por solicitud. Se recalculan marcas tras cada desplazamiento o cambio de ritmo, conservando su origen real/estimado. Las secciones incluyen RMS, pico y muestras recortadas.

Se reutilizan los comprobantes de las frases sin cambios y las secciones previamente dirigidas no reciben las pausas por segunda vez al corregir otro bloque. El editor existente mantiene regrabación por sección. No se enviaron grabaciones, voz ni muestras de Matías al generador de video.

La emoción de una nueva síntesis rioplatense no fue evaluada en audio real: el QA nuevo usa voz fixture y el piloto reutiliza tomas reales ya existentes. No se afirma que los controles editoriales garanticen actuación emocional del TTS.

## Versiones, retención y portadas

Las correcciones siguen usando `StepVersion` y `Export` del proyecto existente. Los cambios de actuación se guardan en Composición: el preflight comprobado fue **Composición · Montaje**, conservando Guion V1, Voz V1 y Assets V1. Los clips de planos sin cambios se reutilizan. Si una corrección cambia la actuación de una escena que tenía video externo, se aplica su alternativa 2D sin generar otro clip de pago durante el montaje.

«Versiones y comparar» permite reproducir montajes anteriores mientras sus exportaciones sigan vigentes. Las rutas validan estudio, proyecto y versión histórica; no dependen de que esa versión siga activa. El plazo actual de entrega es una hora. Una exportación vencida o ausente se explica; no se promete recuperarla. Guardar, fallar o cancelar una regeneración no borra la salida lista anterior.

Las portadas usan la primera imagen vinculada que aparece en las escenas activas, con la ruta privada `/a/<proyecto>/…`. Hay reserva de espacio, lazy load, recorte móvil y fallback al faltar o fallar la imagen. Se usa una imagen nativa para conservar la autenticación de esa ruta; la excepción de lint está limitada a este componente.

## R2

Las nuevas imágenes con contexto de proyecto usan `delta-studio/<hash-estudio>/<slug-corto>-<sufijo-id>/images/<checksum>.webp`. El slug se normaliza, limita a 36 caracteres y tiene fallback para símbolos. El sufijo deriva del ID estable del proyecto; cambiar el nombre visible no cambia las claves ya persistidas. Proyectos con el mismo nombre no colisionan.

La deduplicación sigue siendo por estudio/checksum. Se reutiliza la clave persistida, incluso si tiene el formato histórico. Las cargas nuevas son condicionales y verifican el objeto existente ante conflicto. Los lectores aceptan ambos formatos con checksum y scope de estudio. La recuperación busca primero el artefacto persistido y luego la ruta del proyecto/legado. Vincular una copia local no borra la clave remota. La limpieza local respeta las referencias remotas; no se agregó borrado remoto.

No se migraron, renombraron, movieron, borraron ni publicaron objetos reales del bucket. La prueba de escritura se hizo contra un servidor S3 local sintético.

## Guion: causa comprobada

Los trabajos históricos a67af619, 6d21cbf0 y 59f9f778 solo conservaban exit 1. El control de solo Guion `83290c69-db4e-43cd-9e5a-7f5ee880b9a6`, con el mismo esquema, reprodujo **CODEX_SCHEMA_REJECTED / SCHEMA_URI_UNSUPPORTED**: Codex no acepta `format: uri` en su salida estructurada. No fue la validación de cámara ni un timeout.

Se elimina esa anotación del esquema transmitido y se mantiene la validación local de URLs HTTP(S), escenas y enum de cámaras. La clasificación distingue esquema, autenticación, cuota, modelo, configuración y fallo no clasificado, sin guardar stdout/stderr, prompts ni secretos. La corrección pasó con fixtures; no se ejecutó otro Guion real después del control.

## Evidencia ejecutada

- `pnpm test:shorts`: 7 pruebas.
- `pnpm test:shorts:errors`: 3 pruebas, incluyendo rechazo del esquema, proveedor, JSON, cámaras, conservación del guion y carga fallida del detalle.
- `pnpm test:costs`: 1 prueba de compatibilidad con la política anterior fuera del híbrido.
- `pnpm test:shorts:motion`: 6 pruebas. MP4 completo, acciones por escena, mismo ID, V1/V2, cancelación/fallo sin pérdida y servidor R2 sintético con deduplicación, conflicto condicional y medios históricos.
- `pnpm test:shorts:hybrid`: 3 pruebas con casos de cero/uno/dos clips, precio nulo, destinos inválidos, reservas concurrentes, timeout, recuperación sin reenvío, reintento global y voz por frase. MP4 de 30 s con proveedores simulados.
- Regresión SSE de Cartesia: marcas reales conservadas.
- Navegador integrado: portadas con imagen real y sin imagen; claro/oscuro/móvil sin overflow; edición de actuación y reproducción de cinco segundos; mismo proyecto y una tarjeta; preflight Composición/Montaje, V3 renderizada y comparación con V1 disponible. Estado resumido en `exports/motion-mvp/browser-qa.json`.
- Fotogramas **decodificados del H264**: 10.000 píxeles de cambio en mano/objeto y cero cambios en el ROI fijo del fondo por encima del umbral. `exports/motion-mvp/decoded-frame-qa.json`.
- Entrada HTTP real del servidor fixture: idea → un comando de generación → MP4 30 s, 1080×1920, una tarjeta, sin gates intermedios. `exports/hybrid-mvp/http-qa.json` y `Hibrido-http-automatico-1080x1920.mp4`.
- Piloto OpenRouter real: una escena, un primer fotograma sintético, USD **0.16** confirmado por `usage.cost`, cero reintentos, cero nuevas llamadas de voz o imágenes. Modelo/endpoint y comprobación en `exports/hybrid-pilot/report.json`.

El piloto devuelto mide 720×1280 y 5.041667 s. La composición local lo normaliza a cinco segundos y usa las tomas «¿Cinco?» y «Si recién vendí la última…» ya existentes. Se revisaron fotogramas con giro de cabeza y mano al mentón, sin texto generado. No se hizo un A/B de superioridad. La normalización local y el mux se decodificaron sin errores. No se cambió el MP4 artesanal de 30 segundos ni el primero del usuario.

El bloqueo inicial de Windows se resolvió y se completó el QA del recorrido híbrido en el navegador integrado del chat, sobre una base aislada y proveedores simulados. Desde `/shorts`: una idea y un clic en «Generar short» terminaron en «Listo», una sola tarjeta y MP4 de 30 s, 1080×1920. Se observaron 13,4 s de reproducción sin error, consola sin errores y vistas clara/oscura/móvil; a 390 px no hubo desborde horizontal. Registro en `exports/hybrid-mvp/browser-qa.json` y capturas en `docs/evidencia/hibrido-automatico/`. No se verificó en vivo un short híbrido completo con Codex/Cartesia/OpenRouter reales.

Verificación final: `pnpm check` completó lint, TypeScript y build. El build conservó nueve advertencias de trazado dinámico de Turbopack; no hubo errores. Se repitieron `test:shorts:motion` (6/6) y `test:shorts:hybrid` (3/3), sin fallos.

## Incrementos aplazados

El selector ampliado de imágenes y los cambios de modelo/voz se aplazaron por la prioridad explícita de movimiento. No se cambió Seedream ni se forzó otro perfil. La investigación confirmó el catálogo especializado de imágenes, pero no se incorporó un upgrade de imagen.

OpenRouter TTS permanece documentado como experimento futuro, sin implementación ni transferencia de muestras. Un clon de Cartesia no se traslada por ID. Antes de ensayar otro proveedor deben confirmarse endpoint, español/acento, marcas y retención, usando voz demo/catálogo y autorización específica para cualquier muestra personal. No hay fallback a otra voz.

El modo imagen-a-video ya se usa de forma delimitada en el híbrido; no se habilitó generación de video para todos los shots. La aprobación de este piloto no autoriza campañas de evaluación, nuevas compras ni publicaciones.

## Fuentes oficiales consultadas

- [Catálogo de imágenes](https://openrouter.ai/docs/api/api-reference/images/list-image-generation-models) y [endpoints de imagen](https://openrouter.ai/docs/api/api-reference/images/list-endpoints-for-an-image-model).
- [Generación de video, polling, provider.only y retención](https://openrouter.ai/docs/guides/overview/multimodal/video-generation). Video no es ZDR.
- [Grok Imagine Video 1.5 Lite](https://openrouter.ai/x-ai/grok-imagine-video-1.5-lite). El precio utilizado se verificó además en el catálogo vivo y en el costo efectivamente devuelto.
- [Cartesia: volumen, velocidad y emoción](https://docs.cartesia.ai/build-with-cartesia/capability-guides/volume-speed-emotion). Los controles son orientación; los clones profesionales no admiten ajuste de velocidad por solicitud.
- [OpenRouter TTS](https://openrouter.ai/docs/guides/overview/multimodal/tts), solo para el incremento futuro descrito.

## Archivos principales

Dominio/validación: `motion.schema.ts`, `hybrid.schema.ts`, `voice-direction.schema.ts`, `short.schema.ts`, `visual.ts`, `short-cover.ts`.

Pipeline: `motion-scene.ts`, `motion-plan.ts`, `motion-assets.ts`, `motion-render.ts`, `hybrid-direction.ts`, `hybrid-clip.ts`, `short-script.ts`, `short-audio.ts`, `audio.ts`, `run-stage.ts`, `render.ts`, `images.ts`, `visual-plan.ts`.

Persistencia/proveedores: `openrouter-video.ts`, `codex-failure.ts`, `codex.ts`, `job-diagnostic.ts`, `hybrid.repository.ts`, `accounting.repository.ts`, `job.repository.ts`, `export.repository.ts`, `generation.repository.ts`, `visual.repository.ts`, `short.repository.ts`, `r2.ts`.

Servicios/rutas/UI: `motion-plan.service.ts`, `motion-preview.service.ts`, `project.service.ts`, `short.service.ts`, `export.service.ts`, rutas de animación/híbrido/exportaciones, `motion-editor.tsx`, `hybrid-report.tsx`, `short-history.tsx`, `short-cover.tsx`, colección, compositor inicial, detalle y editor del mismo proyecto. Pruebas en `pruebas/shorts`.
