# Reanudación del elenco y worker vigente

> Actualización posterior: ver [Preview independiente, audio y costos](PREVIEW-INDEPENDIENTE-AUDIO-Y-COSTOS.md). El tope fijo fue retirado y el fotograma ya no requiere Guion válido.
Corrección del 3 de diciembre de 2026, hora de Buenos Aires. Trabajo inspeccionado en modo lectura: `672a233f-1a42-404f-9248-b6156ebcdcc4`.

## Causa comprobada

El supervisor real PID 17428 y su worker PID 31080 arrancaron a las 17:42:56–57. Los archivos que incorporaron el elenco al pipeline fueron modificados después: `motion-assets.ts`, `reference-frame.ts` y `short-script.ts` a las 20:27, y `cast.ts` a las 20:34. El trabajo se inició a las 21:13 y terminó a las 21:14 con ese mismo worker. El supervisor iniciaba `main.ts` una sola vez y no observaba ni recargaba el código del worker. Los imports del pipeline se cargan al arrancar ese proceso.

La inspección confirmó elenco pendiente, direcciones sin elenco/reparto y seis escenas sin huella de referencia. La combinación corresponde a la ruta anterior al soporte de elenco. `loadGeneration` lee el proyecto de PostgreSQL en cada etapa; el payload no incluye una copia de config. No se encontró evidencia de un snapshot viejo de configuración como origen. El proceso anterior sí era anterior a la implementación y no se había recargado; no existía un hash de código registrado por ese proceso histórico.

Se reinició únicamente el supervisor identificado, con cero trabajos activos. Next en puerto 3000 y el nuevo worker se lanzaron juntos desde este checkout. El worker ahora registra PID y huella de fuentes, comprobable en `%TEMP%/delta-ai-studio-dev/dev-cast-fix.log`.

## Cambios

- El worker verifica las fuentes antes de tomar otro trabajo. Si cambian, termina entre trabajos con código 75 y el supervisor lo vuelve a iniciar. No se interrumpe una generación activa para aplicar cambios. Los fallos al leer/verificar las fuentes no permiten reclamar otro trabajo.
- Guion, Imágenes y montaje contrastan el elenco de su contexto con el proyecto vigente. Una copia desactualizada falla explícitamente.
- La dirección del elenco queda ligada a la narración efectiva, incluidas ediciones de bloques hechas en Guion o durante una corrección de Voz. Una dirección anterior o sin huella se reconstruye antes de generar imágenes, manteniendo el texto y la voz aprobados.
- La reescritura de narración conserva el `short_plan`, investigación y metadata necesarios para continuar Imágenes/música. La dirección anterior no se acepta como vigente si cambió la narración.
- Una continuación hacia el video detecta Assets genéricos o sin evidencia de elenco y agenda Imágenes y sus dependencias posteriores, incluso si sus firmas históricas decían “listo”. No vuelve a generar Guion ni Voz si ambos están vigentes. Un render aislado de material no acreditado queda bloqueado.
- Cada escena guarda evidencia de su operación de fotograma, checksum, referencias ordenadas e IDs. El compositor/render exige análisis y reparto vigentes, operación confirmada y artefactos privados que coincidan. La composición realmente usada debe conservar los mismos fotogramas y clips. Sin prueba no exporta un rig genérico.
- Se mantienen el tope acumulado USD 0,60, hasta dos clips y un reintento global. La cotización verifica todas las referencias del plano antes de enviar imágenes/video; no hay bypass ni collage.

## Regresión mínima ejecutada

```powershell
$env:STUDIO_CAST_RESUME_TEST = '1'
node --import tsx --test pruebas/shorts/cast-flow.test.ts pruebas/shorts/cast.test.ts pruebas/shorts/worker-revision.test.ts
Remove-Item Env:STUDIO_CAST_RESUME_TEST
```

Cuatro pruebas aprobadas. PostgreSQL temporal, referencias sintéticas, Codex/Cartesia simulados y transporte OpenRouter interceptado. Recorrido: crear → Guion → editar narración → Voz y revisión de audio por separado → reanudar únicamente Imágenes. El fixture reproduce elenco pendiente y dirección antigua sin reparto; reconstruye las dos fichas y los IDs, y envía las dos imágenes originales del almacenamiento al fotograma S001 con roles correctos. No genera clips ni el MP4 completo. El catálogo simulado que admite una sola referencia bloquea el envío. El montaje genérico y un contexto con config desactualizada se rechazan. Se conservan la Voz y Render del fixture durante la reanudación. Cero cargos reales y cero exportaciones.

Se verificaron tipos y lint de los archivos afectados. No se ejecutó un build ni QA visual/editorial extensa. El preflight del proyecto real, consultado sin encolar ni modificarlo, devuelve `assets, callouts, render`, sin `guion` ni `voz`.

Se compararon huellas del proyecto real completo (config, pasos, artefactos y exports) y del archivo MP4 antes y después del reinicio: sin cambios. No se enviaron sus imágenes a ningún proveedor ni se relanzó su generación.

## Prueba en la misma tarjeta

1. En `http://127.0.0.1:3000/shorts`, abrí **La ficha que salvó el arreglo → Editar y regenerar → Material → Elenco**. Conservá Tomi y Mica y sus referencias; no crees otro proyecto.
2. Para el control visual que harán Matías y Dot, elegí S001 (o el plano que deba contener ambos) y **Previsualizar fotograma**. El worker analiza las referencias pendientes y reconstruye reparto desde el guion vigente, sin sintetizar voz ni generar clips. La llamada real de imagen solo procede si acredita cantidad de referencias, 9:16/1K y precio completo dentro del saldo. Si falta algo, aparece el motivo y se conserva el video anterior.
3. Revisá los nombres de cada plano y la identidad de ambos en el fotograma. Esta entrega no ejecutó ese control real.
4. Después del control, continuar generación en esa tarjeta reconstruye Imágenes → Composición → Montaje. Las versiones anteriores siguen disponibles según retención; el MP4 existente no fue reemplazado por esta corrección.

Límite: la fidelidad de cara/pelo/estilo y la actuación con el proveedor real no se verificaron. Tampoco se demuestra calidad visual con el fixture geométrico. La prueba real del fotograma queda para Matías y Dot, sin afirmarla como realizada.
