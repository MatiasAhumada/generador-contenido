# Historia dinámica y preparación visual persistente

Implementación local, 3 de diciembre de 2026. No se ejecutaron proveedores pagos ni renders de video para esta entrega.

## Uso

En `http://127.0.0.1:3000/shorts`, Crear muestra **Estilo de historia → Historia dinámica** como valor inicial. El selector de producción sigue separado: Híbrido automático o la alternativa 2D existente. Las referencias son opcionales. La selección narrativa no cambia el modelo de voz ni el clon.

Los proyectos anteriores sin este dato siguen en **Clásico**. No se migran sus configuraciones. Para adoptar el preset en la misma tarjeta:

1. Abrir **Editar y regenerar → Material → Estilo de historia**.
2. Elegir **Historia dinámica** y **Guardar estilo de historia**. Guardar no consume proveedores ni reescribe la narración o la voz existentes.
3. Ir a **Imágenes** y usar **Generar etapa → pendientes** para aplicar la nueva dirección visual. Revisar el preflight antes de lanzar: las etapas compatibles de Guion y Voz se conservan; Imágenes y sus dependencias sí cambian.
4. Si falla un clip, **Producción híbrida automática** muestra los fotogramas privados guardados, el modelo y la condición no acreditada. **Reanudar solo clips pendientes** reutiliza dirección, fotogramas y operaciones completadas. Sigue siendo una ejecución de Imágenes con sus dependencias, sin volver a cobrar fotogramas ya confirmados.
5. Como alternativa explícita, aceptar **Usar fotogramas + gráficos animados**. También puede elegirse previamente desde Material. Los actores permanecen quietos en esta alternativa: no se presenta como actuación orgánica ni como clip real.

No se accionó ningún botón de generación ni se guardó este preset en la tarjeta real «La ficha que salvó el arreglo». Una primera comparación por huella confirmó el estado intacto. Durante la comprobación de navegador apareció después un preview externo a estas pruebas (`e946e003-e603-43cf-ba68-805850e45323`, solo assets, finalizado); la huella completa cambió y no se afirma que siga idéntica. El preset real permanece Clásico y las versiones activas de Guion, Voz y Render siguen en 1. El respaldo del MP4 anterior conserva SHA-256 `01cd14090052aa5b9223d034e636d82ed60e04055a712fee54a902c2052d1e8c`.

## Dirección y compatibilidad

Codex recibe un contrato estructurado estricto: gancho visual 0–2 s, problema comprensible sin sonido, acción/resultado por escena, intención de los cortes y resolución visible antes de explicarla. El campo de CTA comercial exige `false`. En la dirección de seis escenas, el primer beat queda limitado a dos segundos. Codex decide hasta dos clips; no se fuerza un número mínimo. Textos, números y UI se componen como gráficos, no dentro de una imagen generada.

El contrato del proveedor no incluye metadatos internos opcionales. La dirección persistida sí registra preset y huella del guion, para detectar cambios sin invalidar la voz por un cambio exclusivamente visual. El flujo de ajuste automático de audio se conserva.

En el camino híbrido se preparan **todos** los fotogramas antes de comprobar o solicitar clips. Con elenco, cada plano recibe las imágenes originales de los IDs asignados, manteniendo orden, roles y evidencia de operación. Un fallo no habilita actores genéricos. Sin referencias, Historia dinámica puede preparar fotogramas originales; no afirma fidelidad a una foto inexistente.

La preparación enlaza artefactos privados al proyecto antes de publicar una versión de Imágenes. Conserva PNG de partida, WebP y clips ya entregados aunque falle una etapa posterior. No cambia claves históricas ni hace público R2. Las miniaturas pasan por `/a/<proyecto>/...` con autorización de estudio/proyecto.

Se comprueban modelo, salida de video, endpoint, duración de 5 s, resolución 720p, 9:16 y soporte de primer fotograma. Un rechazo distingue capacidad no acreditada de entrega pendiente. No hay sustitución silenciosa de modelo o proveedor. Las solicitudes inciertas no se reenvían automáticamente; se mantienen idempotencia y límites de reintentos existentes. **No se restablece el tope fijo de USD 0,60.** Se muestran estimación cuando existe y consumo confirmado.

## Causa observada y corrección

El trabajo real `c36c46f9-da08-4f34-a918-45f540a56c18` falló en Imágenes con `REFERENCE_NOT_HONORED`, ambas referencias analizadas y cero operaciones. El código anterior comprobaba compatibilidad de video antes de preparar fotogramas. El diagnóstico guardado no permite atribuir a una condición concreta del catálogo aquel fallo histórico; no se volvió a consultar ni ejecutar al proveedor para inventar esa atribución.

Ahora los fotogramas sobreviven a un rechazo de clip, y el nuevo diagnóstico identifica las capacidades faltantes y el modelo cuando la respuesta del catálogo permite determinarlas. Ni la tarjeta real ni sus fotos se modificaron para probarlo.

## Evidencia técnica reproducible

Desde la raíz de la app, en PowerShell:

```powershell
$env:STUDIO_CAST_INDEPENDENT_TEST='1'
$env:STUDIO_CAST_RESUME_TEST='1'
$env:STUDIO_DYNAMIC_STORY_TEST='1'
node --import tsx --test pruebas/shorts/cast-flow.test.ts pruebas/shorts/cast.test.ts pruebas/shorts/short-timing.test.ts pruebas/shorts/worker-revision.test.ts
```

Resultado: **9 pruebas aprobadas**, sin omisiones. Base de datos y almacenamiento aislados, proveedores simulados y referencias sintéticas. Se prueba por `/api/shorts` y las rutas del editor:

- Nuevo proyecto dinámico; proyecto previo clásico; persistencia sin modificar Guion/Voz.
- Fixture de dos celulares indistinguibles al abrir, búsqueda visible de Mica y coincidencia de serie `SN-472`. Apertura, acción y cierre forman parte de la dirección, no de una historia pegada al pipeline general.
- Seis fotogramas privados persistidos antes del primer intento de clip; rechazo por primer fotograma no soportado; miniaturas autorizadas accesibles; versión activa anterior conservada.
- Reanudación con el mismo proyecto y las mismas operaciones de fotogramas; hasta dos clips simulados. Alternativa gráfica explícita sin solicitar clips.
- Preview independiente con dos referencias y guion inválido; reconstrucción de reparto al reanudar; precio superior a USD 0,60 sin bloqueo; narración larga completa en 30 s con fixture de audio; contratos JSON estrictos y rechazo de worker obsoleto.

También se ejecutaron `pnpm typecheck` y ESLint focalizado sin errores. No se ejecutó un build completo. Los archivos de clip del test son dobles de prueba: **no acreditan calidad visual, actuación ni un MP4 final reproducible**. La evaluación editorial y visual real queda para Matías y Dot, incluyendo fidelidad del elenco, legibilidad sin sonido y encaje con la voz. No se enviaron fotos del usuario ni se generó una pieza nueva.
