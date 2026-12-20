# Elenco de referencia por proyecto

> Actualización posterior: ver [Preview independiente, audio y costos](PREVIEW-INDEPENDIENTE-AUDIO-Y-COSTOS.md). El tope fijo fue retirado y el fotograma ya no requiere Guion válido.
Implementación integrada en Crear y en Editar y regenerar → Material. Fecha de comprobación: 3 de diciembre de 2026.

## Uso

1. En Short Studio elegí Híbrido automático, 30 s. En Elenco de referencia, completá nombre y rol y agregá una imagen individual. Repetí para los demás personajes (máximo seis). Idea + elenco + Generar short mantiene la generación automática habitual.
2. Para probar exclusivamente un fotograma, entrá a la misma tarjeta con Editar y regenerar. En Material podés agregar, reemplazar y quitar referencias, y usar Analizar [nombre]. Al generar normalmente se analizan automáticamente; la acción manual es opcional.
3. Prepará solo Guion desde su pestaña con Generar etapa, sin iniciar Generar video. El guion incluye el storyboard y el reparto automático. En Material → Elenco elegí S001–S006 y pulsá Previsualizar fotograma. Esta acción solo agenda un trabajo efímero de Assets: no sintetiza voz, no crea clips ni renderiza el short.
4. Debajo aparecen los nombres asignados a cada escena y la imagen vertical. Un fotograma confirmado se reutiliza por proyecto cuando coinciden referencias, asignación, dirección, modelo, resolución y modo de proveedor. Continuar generación usa esa misma operación; no se sustituye la versión activa del guion, voz, imágenes ni montaje por la prueba.

La referencia general anterior y el elenco individual son alternativas explícitas. Para cambiar entre ambos, quitá la selección actual; los objetos históricos y las exportaciones no se eliminan. No hay collage automático ni sustitución por el rig 2.5D.

## Contrato y privacidad

Cada miembro conserva su ID al reemplazar la imagen. La normalización existente valida PNG/JPEG/WebP estáticos, elimina metadatos y guarda en almacenamiento privado del proyecto (R2 privado cuando está configurado). La carga inicial completa tiene un límite agregado de 1,8 MB en base64, además del límite individual; se valida antes de crear el proyecto.

Codex recibe cada imagen individual por su entrada visual existente y devuelve una ficha validada, cacheada por huella. Su pase de guion/dirección devuelve `reparto` para todas las escenas. El servidor rechaza personajes omitidos, IDs ajenos o duplicados y escenas desordenadas. Solo se envían las imágenes de los IDs asignados al plano, en el mismo orden que su nombre, rol y ficha. Se pide conservar rostro, pelo, proporciones, rasgos, vestuario y estilo, cambiando pose/expresión/encuadre; eso es dirección al proveedor, no garantía de fidelidad.

Reemplazar una referencia cambia la firma de Assets y sus dependencias. No vuelve a sintetizar la voz ni reescribe el guion aprobado por ese solo cambio: la dirección visual se actualiza en Assets cuando es necesario. Las asignaciones antiguas no se muestran como vigentes tras el cambio.

## Bloqueos y presupuesto

El modelo y la calidad guardados no cambian. Antes del envío se requiere un endpoint inequívoco que acredite la cantidad exacta de referencias del plano, 9:16, 1K y tarifa completa de imágenes de entrada/salida, sin cargos desconocidos. El perfil local también limita referencias. Si el endpoint acepta solo una y el plano tiene dos, se informa esa diferencia y no se envía ninguna. La ausencia de catálogo/capacidades/precio deja un bloqueo explícito en Material → Elenco y un error tipado del trabajo; nunca usa un muñeco genérico.

El fotograma usa el libro de operaciones y reservas existente: tope acumulado OpenRouter USD 0,60 por short híbrido, incluidos fotogramas y clips. No reenvía una operación con entrega/cobro inciertos. Los dos clips máximos y el reintento pago global siguen controlados por el pipeline previo. La prueba de fotograma no consume ese reintento ni dispara un clip. Cartesia, su clon y sus ajustes no cambian.

Para habilitar un modelo real faltaría recibir de su catálogo: endpoint/proveedor único, mínimo/máximo de referencias que cubra cada plano, soporte de 9:16 y 1K, precio por imagen de entrada y salida y ausencia de otros cargos no cotizados. Si la respuesta no acredita esos datos, se debe adaptar el parser a documentación/metadata oficial verificable; no inventar una tarifa ni eliminar la protección.

## Evidencia técnica ejecutada

- `node --import tsx --test pruebas/shorts/cast.test.ts pruebas/shorts/cast-flow.test.ts`: contrato de reparto y cotización + flujo HTTP con PostgreSQL temporal, imágenes sintéticas y proveedor simulado.
- Crear con dos referencias distintas; análisis independiente y fichas distintas; entrada visual de Codex recibe bytes de la imagen en su adaptador simulado.
- S001: dos imágenes WebP reales del almacenamiento privado, verificadas byte a byte en el cuerpo del adaptador OpenRouter, con IDs, nombres y roles correctos y aspecto 9:16. S002: únicamente la imagen de su personaje asignado.
- Salida de prueba 720 × 1280; descarga privada autenticada, acceso anónimo rechazado. Fotograma reutilizado sin otro POST, también desde un nuevo trabajo del mismo proyecto.
- Endpoint simulado de máximo una referencia bloquea el plano de dos antes del envío y deja el motivo concreto. IDs inválidos, reparto incompleto y precio incompleto rechazados.
- Reemplazo conserva ID y una sola tarjeta; versiones activas de Guion/Voz/Render y la URL del fotograma previo siguen disponibles. Cero trabajos de voz, cero exports/render completo y cero cargos reales en el ensayo.
- Navegador integrado del chat: acceso a Short Studio del fixture, formulario Crear con elenco, misma tarjeta → Editar y regenerar → Material → Analizar Ana → Previsualizar fotograma; se observaron la imagen S001 y el reparto «Teo, Ana», luego un personaje por escena. Sin ronda visual/editorial.
- Comprobaciones técnicas: typecheck y lint de los archivos afectados. No se ejecutó build ni generación completa para esta entrega acotada.

## Reproducir sin gasto

Desde la carpeta de la app, PowerShell:

```powershell
$env:STUDIO_CAST_QA = '1'
node --import tsx --test pruebas/shorts/cast-flow.test.ts
```

Esperá `CAST_QA_READY`. Abre un Next aislado en `http://127.0.0.1:3020`, con usuario `cast-fixture` y contraseña `cast-fixture-123`, base temporal y proveedores simulados. En la única tarjeta: Editar y regenerar → Material, Analizar Ana (es la referencia reemplazada por la regresión), S001 → Previsualizar fotograma. No pulses Generar video si solo querés el ensayo. Para cerrar y limpiar la base temporal:

```powershell
Set-Content .local/cast-qa.stop stop
Remove-Item Env:STUDIO_CAST_QA
```

El modo interactivo es temporal, no sustituye la app habitual de puerto 3000. Los logs/evidencia del ensayo quedan en `%TEMP%/delta-ai-studio-dev/`; no contienen claves ni imágenes del usuario.

## Límites sin verificar

No se hicieron solicitudes reales a Codex/OpenRouter ni se usaron imágenes de Matías. Falta verificar en proveedor real: capacidad/precio publicados para el modelo configurado, calidad del análisis, preservación de rostros/pelo/estilo y continuidad multirreferencia. El mock comprueba transporte/selección/roles; no demuestra esa fidelidad. Tampoco se generó un short de 30 s ni se probó R2 contra el bucket real en este encargo. La QA visual/editorial queda a Matías y Dot.
