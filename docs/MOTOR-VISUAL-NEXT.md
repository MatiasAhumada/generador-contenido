# Motor visual y exportación de video

## Entorno

Aplicá `pnpm db:deploy` en la base de desarrollo. Instalá Chromium o Google
Chrome y una compilación de FFmpeg con `libx264`, AAC y `libass`. El worker usa
Chrome del sistema y busca FFmpeg en `PATH`. Podés elegir los ejecutables con
`STUDIO_CHROMIUM_BINARY` y `STUDIO_FFMPEG_BINARY` mediante rutas absolutas.

Configurá `STUDIO_EXPORT_ROOT` como directorio temporal absoluto y privado,
compartido por Next y el worker. El valor predeterminado es `delta-studio-exports`
dentro del directorio temporal del sistema. El worker publica los MP4 allí.
Cada exportación vence una hora después de publicarse. El worker barre las
vencidas cada 15 segundos y limpia directorios de trabajo, clips en caché y
archivos huérfanos con más de 24 horas. Las versiones preservan los materiales
para volver a montar.

En modo `fixture` se usan imágenes deterministas sin llamadas de generación.
En modo `live`, `STUDIO_PROVIDER_ACCOUNTS` admite `openRouterKey` por estudio.
`modelo_openrouter`, `calidad` y las referencias se fijan en los parámetros de
`assets`. La tarifa puede ajustarse en `/api/coste/tarifas` bajo `imagenes` con
la clave `modelo:resolucion`. Se reserva el importe previsto y se guarda el coste
que informa el proveedor cuando está disponible. Una llamada de resultado
incierto queda en revisión. [API de imágenes de OpenRouter](https://openrouter.ai/blog/tutorials/image-generation/).

Con `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`,
`R2_BUCKET_NAME` y `R2_PUBLIC_URL` se configura el almacenamiento de imágenes
WebP nuevas. `R2_PUBLIC_URL` es opcional; dejala vacía para el bucket privado
recomendado. La configuración usa exactamente esos cinco nombres y sus valores
se guardan fuera de Git. La app obtiene cada imagen mediante su clave privada
después de verificar el estudio. No se importan las imágenes ni los mapas R2
del legado.

Durante una subida fallida, el resultado pagado se conserva en
`STUDIO_MEDIA_ROOT/image-recovery`, hasta 512 MiB y 24 horas. Reintentar el
trabajo recupera el mismo resultado y no repite el cargo. Después de confirmar
la subida, las imágenes se leen de R2 y se elimina su copia local si ninguna
referencia local todavía la necesita. Si no queda ni el archivo de recuperación
ni el objeto remoto, la operación pasa a revisión. Con R2 vacío se usa el modo
local de desarrollo; una configuración parcial se informa como error.
[SDK de JavaScript para R2](https://developers.cloudflare.com/r2/examples/aws/aws-sdk-js-v3/).

## Flujo por API

- `POST /api/proyectos/{pid}/generar` con `{"tanda":"video"}` ejecuta el recorrido completo. `{"tanda":"montaje"}` parte de los pasos existentes y vuelve a montar aunque el render previo siga vigente.
- `GET /api/proyectos/{pid}/previsualizacion` expone la pista, los planos, sus cortes y los subtítulos temporizados. Las rutas `callouts/vista` y `cartelas/vista` exponen las capas del plano solicitado.
- `PUT /api/proyectos/{pid}/direccion`, `/redactor` y `/cartelas` actualizan los planos. Las cartelas aceptan `titulo` y `subtitulo`. `PUT /api/proyectos/{pid}/callouts/plan` admite paleta, rótulos, subtítulos y transición `corte`, `fundido` o `negro`.
- Para rehacer un plano enviá `{"unidades":["S001"]}` a `POST /api/proyectos/{pid}/pasos/assets/ejecutar`. Las imágenes vigentes se vuelven a enlazar por checksum y los cambios de contenido afectan la clave de reutilización del plano.
- `POST /api/proyectos/{pid}/estilo/referencias` permite subir imágenes. `PUT /api/proyectos/{pid}/estilo/seleccion` selecciona rutas propias. Las propuestas de guía, catálogo y moodboard devuelven un trabajo. La aprobación del moodboard fija sus láminas como referencias del proyecto.
- `POST /api/proyectos/{pid}/sonido/archivos` permite subir música o efectos. `PUT /api/proyectos/{pid}/sonido` acepta la pista de música, su volumen y efectos con `archivo`, `t` y `volumen`. `repaso` guarda notas ancladas a un plano. `capturas` guarda imágenes anotadas con referencia temporal. Las rutas `repaso/aplicar` y `capturas/aplicar` encolan la edición y registran su aplicación al finalizar.
- El resultado de `render` devuelve `vista`, `descarga` y `vence`. El endpoint autenticado admite `Range`, `If-Range` y `HEAD`. La exportación activa vencida responde `410`. Un estudio distinto recibe `404`.

## Verificación

En una base desechable en loopback, aplicá las migraciones e importá los
usuarios del [fixture de la fase 2](PERSISTENCIA-E-IMPORTACION-NEXT.md).
Configurá `DATABASE_URL`, `STUDIO_IMPORT_DATABASE`, `STUDIO_MEDIA_ROOT` y un
`STUDIO_EXPORT_ROOT` propio de la prueba. Con FFprobe instalado, ejecutá
`pnpm check` y `pnpm test:phase4`. El ensayo levanta Next, el worker y un
servidor S3 simulado en loopback. Comprueba fallos parciales de R2, reproducción,
acceso entre estudios, rangos, fecha de vencimiento y borrado. FFprobe verifica
dimensiones, duración y pistas, y FFmpeg comprueba un fotograma del cierre.

En el ensayo con un proyecto sintético preparado desde el fixture histórico
`git show 1c6af30^:pasos/prueba_pasos_visuales.py`, Next leyó el plan
versionado, los 11 planos y el WAV generado por Python. La exportación de Next
a 640×360 conservó la duración de 56,33 segundos, la frecuencia de 12 fps y
las pistas H.264 y AAC del MP4 de referencia.
