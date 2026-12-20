# Fotograma aprobado → MP4

Revisión: `editorial-video-v1`. Se quitó el bloqueo incondicional. En la tarjeta existente, **Animar fotograma aprobado** programa solo Imágenes/Composición/Montaje; rechaza el plan si requiere volver a ejecutar Guion o Voz. El fotograma aprobado se vincula a la firma de Imágenes y se verifica por checksum y acceso privado de proyecto.

Imágenes usa la voz guardada para cubrir su duración con ventanas de hasta cinco segundos. Incluye en cada ventana las acciones de dirección que se solapan; no regenera el guion. Los clips reciben exactamente el PNG derivado del archivo aprobado, conservando su contenido, y dirección de la historia. No se usa el render procedural ni un fotograma estático como reemplazo. Se mantienen los otros modos.

Antes de enviar se exige precio conocido y soporte de imagen inicial, cinco segundos, 720p y 9:16. El preflight suma todos los clips todavía sin operación, y cada reserva vuelve a comprobar el tope acumulado de USD 1. Los clips editoriales tienen namespace propio; el límite de dos clips del híbrido legado no se altera. El modelo/proveedor se fijan por la cotización validada. No hay reintento pago automático.

Las operaciones incluyen fotograma, dirección, modelo, aspecto, resolución y modo de proveedor. Un ID remoto guardado reanuda polling aun en otro trabajo. Una entrega sin ID conserva reserva y no se reenvía. Los clips completados se recuperan por checksum; las reservas inciertas siguen contando. La exportación usa exclusivamente clips verificados y mezcla la narración existente mediante el compositor normal, con subtítulos y música local existentes. No congela imágenes para completar el tiempo.

## Cómo retomar la tarjeta real

1. Abrir http://127.0.0.1:3000/shorts y la misma tarjeta del ascensor. Recargar si estaba abierta.
2. Confirmar pie de panel `Revisión editorial-video-v1` y fotograma aprobado.
3. Pulsar **Animar fotograma aprobado**. Seguir el monitor hasta Montaje; el MP4 aparece en Video final.
4. Si la entrega queda pendiente, volver a pulsar esa misma acción: reutiliza clips/IDs guardados y las etapas anteriores. No volver a generar el fotograma ni la voz.
5. Si falta precio/capacidad o presupuesto, detenerse en el motivo mostrado. No se habilita un fallback visual ni se borra la reserva.

El puerto 3000 estaba apagado. Se comprobó que no había trabajos reales queued/running y se levantó `pnpm dev`; worker pid 3172, revisión inicial adfff71775f2. El GET del endpoint editorial respondió 401 sin sesión con encabezado X-Short-Studio-Revision=editorial-video-v1, acreditando el código servido sin modificar la tarjeta.

## Verificación sin gasto

`node --import tsx --test pruebas/shorts/editorial-video.test.ts pruebas/shorts/editorial-frame.test.ts`

Seis tests aprobados, además de typecheck y ESLint focalizado. La integración crea una base desechable, usa los servicios de Short Studio y su worker: prepara voz fixture, guarda un fotograma sintético aprobado, llama a la misma acción de animación y exporta. Comprueba seis operaciones, Guion/Voz/Revisión sin versiones nuevas, archivo 360×640 de 30.000 s con audio, cotización ausente sin submit, timeout con ID/polling en un trabajo nuevo con un solo submit/costo, reuso y timeout sin ID sin reenvío.

MP4 técnico producido por el pipeline: `.local/editorial-video-qa/5f7f7f0b3ffe/editorial-fixture-30s.mp4`. Es geometría y audio simulados; no acredita estilo, actuación, voz ni continuidad del proveedor real. No se ejecutó ninguna generación pagada, ni se modificó la tarjeta real. La validación de capacidades y costo del endpoint real ocurre al lanzar la prueba del usuario; puede bloquearse de forma explícita si el catálogo no confirma esos datos.
