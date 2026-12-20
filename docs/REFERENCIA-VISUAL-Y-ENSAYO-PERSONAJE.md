# Referencia visual y ensayo local de personaje

Implementación en la app existente, 3 de diciembre de 2026. Sin publicaciones, instalaciones, cambios de claves, planes, clon o modelo de Cartesia.

## Referencia opcional

Crear un short permite elegir una foto, previsualizarla, reemplazarla o quitarla. La preparación de la imagen deshabilita Generar hasta terminar. La referencia requiere Híbrido automático de 30 s; el recorrido sin foto conserva su comportamiento. La interfaz informa que la foto se enviará a la sesión Codex para analizar y a OpenRouter para condicionar fotogramas; no comparte la voz.

En una tarjeta existente, «Editar y regenerar» → Material permite cambiar la referencia conservando el mismo ID y el MP4 anterior. También permite analizarla sin iniciar un short completo. Cambiar la foto altera la firma de Assets y sus dependencias; no vuelve a sintetizar la voz ni reescribe la narración vigente. La dirección visual se actualiza usando esa narración.

La carga admite PNG/JPEG/WebP, hasta 10 MB antes de la preparación del navegador; se reduce y reencodifica a WebP. El servidor vuelve a validar formato, imagen estática, dimensiones mínimas de 64 px, máximo de 20 millones de píxeles y petición acotada. La imagen final elimina EXIF y ubicación. Se vincula al proyecto como artefacto privado y usa R2 privado si está configurado; se lee por la ruta de medios autenticada. No se publica el bucket ni se usa una URL pública para el condicionamiento. Quitar la foto desactiva la referencia actual; los artefactos históricos del proyecto conservan su política de retención.

La ficha validada incluye sujeto/objeto, rasgos, vestuario, entorno, paleta, estilo, iluminación e invariantes. Está vinculada al checksum de la imagen normalizada y se reutiliza si no cambia. El CLI instalado declara `codex exec --image`; el adaptador adjunta un archivo temporal privado, sin habilitar shell ni otras herramientas. Un modelo o instalación que rechace la imagen produce un error; no se simula un análisis real ni se leen como órdenes los textos de la foto.

La ficha llega al storyboard y a cada prompt de fotograma. El adaptador de imágenes recibe realmente `input_references` con bytes WebP y endpoint fijado. Para el flujo con foto se exigen soporte verificable de referencia, 9:16, 1K y precio completo, incluyendo entrada. No se usa la tabla de precios fijos para autorizar esos cobros. Una cotización incompleta o un clip no aprovechable detienen ese trabajo y dejan un motivo en la referencia; no se entrega el personaje genérico como si reprodujera la foto. Las escenas no elegidas para video usan fotogramas nuevos condicionados con gráficos animados y se describen como tales, sin prometer actuación orgánica.

Se mantienen el tope acumulado de USD 0.60 para OpenRouter, dos clips iniciales y un reintento pago total. Imágenes y resultados inciertos consumen la reserva. Un fotograma entregado se reutiliza; una entrega incierta no se reenvía automáticamente. Los modos real y fixture tienen huellas separadas para estos nuevos artefactos.

## Ensayo local de cinco segundos

Se puede cargar y analizar una referencia para este ensayo en un proyecto de cualquier modo, sin cambiarlo. La generación completa con foto exige Híbrido automático; los otros modos avisan antes de generar Assets y conservan el video anterior.

En el mismo editor, Material → Referencia visual:

1. Cargar una referencia de personaje y pulsar «Analizar referencia» si no existe ficha. Esto usa Codex conectado; no genera voz, imágenes ni video remoto.
2. Abrir «Probar personaje · 5 s».
3. Elegir pose/intensidad y cámara independiente; pulsar «Crear prueba local».

El ensayo usa un rig vectorial 2.5D local: fondo, plano intermedio, cuerpo articulado y primer plano con distinta profundidad/paralaje. El cuerpo entra, desacelera, frena, reacciona y se asienta. Piernas, brazos, torso, cabeza y expresión tienen parámetros separados; la cámara continúa su trayectoria después de detenerse el desplazamiento del cuerpo. Vestuario simple (incluyendo delantal o gorra cuando la ficha lo describe) y colores se derivan de la ficha. No es un zoom sobre la foto, un contador ni una reconstrucción de rostro/3D. El rig es humanoide y rechaza fichas de otro tipo de sujeto.

`character-preview.schema.ts` valida acción, tiempos, pose, intensidad y cámara. `character-scene.ts` evalúa esas curvas; Sharp rasteriza y FFmpeg exporta 120 cuadros a 24 fps, 540×960, sin audio. No requiere Three.js, GPU ni otro servicio.

El POST privado `/api/proyectos/[pid]/animacion/personaje` prepara el clip y el GET lo reproduce con alcance de estudio/proyecto. Es caché de prueba de una hora, no una nueva exportación del short. No crea trabajos de generación, otra tarjeta, StepVersion ni sustituye el MP4; no guarda cambios globales. La modalidad principal del proyecto sigue igual. Si la foto cambia durante el render, la respuesta pide repetir la vista previa.

## Evidencia técnica y límites

`pruebas/shorts/character-preview.test.ts` analiza una referencia ficticia con un analizador fixture explícito y prueba entrada, frenada, cambio de pose, independencia de cámara y límites de parámetros. Exporta un MP4 y exige con ffprobe exactamente 5 s, 540×960 y ausencia de pista de audio. No hace solicitudes de IA.

Artefactos reproducibles:

- `exports/reference-character/Referencia-ficticia.png`.
- `exports/reference-character/Personaje-referencia-5s.mp4`.
- `exports/reference-character/ensayo.json`: ficha y dirección usadas.
- `exports/reference-character/Personaje-desde-editor-5s.mp4`: descarga real de la vista previa preparada desde el editor.
- `exports/reference-character/browser-qa.json`: comprobación de entrada y reproducción de cinco segundos sin error.

Ejecutar solo el ensayo técnico: `node --import tsx --test pruebas/shorts/character-preview.test.ts`.

La fase de referencia también pasó las regresiones de dos imágenes sintéticas distintas, fichas/fotogramas diferentes, envío del condicionamiento mediante transporte interceptado, reutilización, errores de análisis, reemplazo con mismo ID y conservación del MP4. La regresión de montaje detectó y corrigió un desfase de FPS entre clips/placas y exige 30 s. Esas pruebas completas se ejecutaron antes del cambio de prioridad al prototipo; no son una generación real ni una evaluación editorial.

El analizador fixture de la muestra extrae colores de posiciones conocidas de la imagen sintética; no demuestra comprensión visual de fotos reales. No se hizo una nueva llamada real a Codex con imagen ni a OpenRouter/Cartesia. Quedan para Matías y Dot el QA visual/editorial, la calidad de actuación, continuidad, lectura sin audio y fidelidad con fotografías reales. No se afirma que este rig reproduzca personajes arbitrarios ni que supere al proveedor de video.

El recorrido técnico integrado fue Short Studio → Editar y regenerar → Material → cargar `Referencia-ficticia.png` → Analizar referencia → Probar personaje → Crear prueba local. El navegador integrado reprodujo el resultado hasta el final, duración 5 s, 540×960, error de video nulo. No se pulsó Generar video ni se creó otro trabajo de 30 s. El prototipo recibe un preset estructurado editable; este ensayo no ejecutó un pase nuevo de dirección real con Codex.

La base aislada confirmó un proyecto y cero Job, Export y CostEvent tras ese recorrido. El MP4 descargado desde la UI también mide exactamente 5.000000 s. Pasaron TypeScript, lint y la prueba focalizada del personaje (1/1). No se repitió un batch ni un build de producción para esta última incorporación; el build de la fase anterior de referencia había pasado con nueve advertencias de trazado de Turbopack. El MP4 artesanal anterior conserva su checksum.

## Estabilidad de desarrollo

El bucle de Fast Refresh reapareció incluso con logs fuera del repositorio. Turbopack advertía trazado de todo el proyecto por accesos dinámicos de medios y CLI. El arranque de `pnpm dev` y `dev:web` usa ahora Webpack, manteniendo HMR para cambios de código; la producción no cambia. El acceso y el ensayo se comprobaron con ese arranque. Mover únicamente los logs no había sido una solución definitiva.

## Fuentes y archivos

Capacidades y precios se verifican contra el [catálogo especializado de imágenes](https://openrouter.ai/docs/api/api-reference/images/list-image-generation-models) y los [endpoints del modelo](https://openrouter.ai/docs/api/api-reference/images/list-endpoints-for-an-image-model); cualquier dato ausente bloquea la operación con referencia.

Archivos principales: `visual-reference.schema.ts`, `visual-reference.service.ts`, `reference-analysis.ts`, `visual-reference.tsx`, `reference-frame.ts`, `reference-image.ts`, integración en `short-script.ts`, `hybrid-direction.ts`, `motion-assets.ts`, `hybrid-clip.ts`; `character-preview.schema.ts`, `character-scene.ts`, `character-preview.ts`, `character-preview.service.ts`, `character-preview.tsx` y rutas privadas de referencia/análisis/ensayo.
