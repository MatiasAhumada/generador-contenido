# Delta Studio · plan de implementación revisado

[Guía en Jira](https://codev-crew.atlassian.net/browse/COD-1748)

## Decisión de arquitectura

Conservar Next.js, Prisma, worker, contabilidad y FFmpeg. Sustituir el flujo de creación por etapas verificables. Una reescritura completa arriesga el historial y duplica funciones existentes. Reconsiderar solo si la prueba de recuperación demuestra una incompatibilidad concreta.

En [el video](https://www.youtube.com/watch?v=2drvLH-3o0Q&t=330s) los subtítulos describen idea asistida, investigación, guion, voz, sonido, escenas 3D y revisión. [En 16:36](https://www.youtube.com/watch?v=2drvLH-3o0Q&t=996s) se trata el alquiler de GPU. [Recursos del autor](https://recursos.skilio.com/fabrica-youtube/). Adoptar el recorrido y la revisión. Se propone caricatura 2D con movimiento local para probar economía y consistencia. El costo de GPU del ejemplo no representa el total de Delta. Revisión documental y de código, sin validación visual de la app ni generación paga.

Codex es el único que planifica, decide y revisa. El worker ejecuta, persiste y aplica límites. OpenRouter es la única integración externa de generación multimedia. Sin Claude, Vast.ai, Cartesia directa ni VPS obligatorio. La consulta de fuentes y el almacenamiento son funciones auxiliares. Los modelos disponibles se descubren en la cuenta. No asumir que mayor esfuerzo mejora todos los pasos.

## Presupuesto revisado

Se retira la previsión anterior de USD 29,40 por 100 videos porque dependía de Cartesia y una tarifa externa. El [catálogo de voz](https://openrouter.ai/api/v1/audio/speech/models) ofreció v4 y v4 Turbo con PCM y marcas de palabra, sin precio en esa consulta. Validar [imágenes](https://openrouter.ai/api/v1/models?output_modalities=image) por unidad real y resolución. Precio ausente no equivale a cero.

Ejemplo de sensibilidad, no cotización. Para seis imágenes a USD 0,03 efectivos y voz a USD 0,05 por pieza, 100 videos suman USD 23 de medios. Con 20 % de imágenes rehechas suman USD 26,60. Cuatro ilustraciones sin repetición reducen medios a USD 17. Añadir uso de Codex, referencias, comisiones, almacenamiento, electricidad y descartes. Comparar costo por publicación aprobada y por mil vistas.

Formato propuesto de 35–45 s para alcance. [TikTok Rewards](https://support.tiktok.com/en/business-and-creator/creator-rewards-program/how-is-the-creator-rewards-program-different-from-the-tiktok-creator-fund) requiere una duración mayor para monetización. Probar 65–75 s aparte si corresponde. [YouTube](https://support.google.com/youtube/answer/1311392?hl=en) exige originalidad. Variar historias y aporte editorial. Publicación automática fuera del alcance.

## Convenciones y cierre

Un chat por ticket. Releer en Rovo descripción, comentarios, adjuntos y bloqueos. Aplicar completo el prompt-base-tecnico-y-flujo-de-tickets.md adjunto al chat, AGENTS.md, README y CLAUDE.md si existe. Preservar cambios previos. TypeScript estricto, SOLID, responsabilidad única, dependencias hacia el dominio y pruebas de contratos. Evitar abstracciones sin consumidor.

UI mobile first con primitives únicas shadcn, variantes CVA y tokens compartidos. Si hay interfaz afectada, validar en el navegador integrado del chat a 360 y 390 px, luego 768 y 1440. Sin gstack ni sustitutos headless. Registrar evidencia de navegación, teclado y desbordes.

Ejecutar pruebas específicas, pnpm lint y pnpm build sin errores ni advertencias. Usar simulación salvo autorización para gasto. Solo con validaciones completas, commit acotado y push normal a dev verificado. Después pasar a Finalizado y comprobarlo. Ante bloqueo, informar y dejar abierto.

## Orden de implementación

### [COD-1749](https://codev-crew.atlassian.net/browse/COD-1749) · 1. Asegurar la base de trabajo en dev y reproducir el estado inicial

La mudanza dejó renombres preparados y módulos nuevos sin seguimiento, incluidos adaptadores en uso. Revisar HEAD, remoto, índice y archivos ignorados. Separar la migración de cambios ajenos con inventario acordado. Revisar enlaces pnpm, Prisma, volúmenes y rutas de exportación. No resetear datos.

**Aceptación**

Probar instalación reproducible desde copia limpia del conjunto autorizado, web y worker simulados, reapertura de un proyecto histórico y pnpm test:costs, test:shorts y test:shorts:errors. Si faltan fuentes locales sin autorización para incluirlas, identificar archivos y bloquear el push.

### [COD-1750](https://codev-crew.atlassian.net/browse/COD-1750) · 2. Unificar Delta Studio y construir la base mobile first

Revisar layout, Brand, shell, globals.css, login, pie, metadata, errores y títulos de proveedores. Unificar tokens y primitives shadcn. Una columna base, márgenes de 16 px, controles de 44 px, foco visible y diálogos con teclado. Ampliar según espacio real.

**Aceptación**

Buscar marcas anteriores en superficies visibles y accesibles. Conservar IDs históricos. Verificar nombre una sola vez, navegación y reproductor sin recortes ni ocultar overflow global. Guardar comparativa antes/después.

### [COD-1751](https://codev-crew.atlassian.net/browse/COD-1751) · 3. Definir el plan de producción y aislar decisiones de ejecución

Seguir short.service, run-stage, worker y esquemas. Definir contrato versionado y validado para idea, género, evidencias, guion, escenas, voz, recursos y criterios de revisión. Codex propone acciones tipadas. El servidor valida y ejecuta una lista cerrada. Separar persistencia y transporte del dominio.

**Aceptación**

Probar plan válido, versión desconocida, escena inexistente, intento de comando arbitrario y lectura de proyecto anterior. Ninguna salida del modelo puede ejecutar shell, saltar límites ni leer secretos.

### [COD-1752](https://codev-crew.atlassian.net/browse/COD-1752) · 4. Elegir el modelo de Codex por calidad medida

Reutilizar codex-connection.ts model/list y codex.ts codexJson en modo de solo lectura. Comparar configuración actual y alternativa de mayor capacidad con esfuerzo admitido, sin fijar modelos inexistentes. Reservar mayor esfuerzo para guion difícil y revisión.

**Aceptación**

Preparar 12 ideas de ficción, ciencia y negocios. Medir validez JSON, exactitud, gancho, coherencia, tiempo y consumo por variante. Elegir la menor carga que supere el umbral definido antes del ensayo. Simular cuota agotada y modelo retirado. Registrar resultados reales solo con ejecución autorizada.

### [COD-1753](https://codev-crew.atlassian.net/browse/COD-1753) · 5. Centralizar generación multimedia en OpenRouter

Consolidar openrouter, openrouter-speech, openrouter-video y reference-image tras contratos por capacidad. Consultar catálogo y validar modalidad, voz, formato, referencias y marcas. Extraer PCM, duración y WordMark de cartesia.ts. Cambiar el default de text.ts para proyectos nuevos y preservar lectura histórica.

**Aceptación**

Probar imagen y voz simuladas, 401, 429, timeout, catálogo vacío y modelo incompatible. Sin clave Cartesia ni llamadas directas a otros proveedores. Ningún secreto llega al navegador. Si una capacidad falta, informar la solución sin gasto alternativo oculto.

### [COD-1754](https://codev-crew.atlassian.net/browse/COD-1754) · 6. Cotizar, limitar y conciliar el costo por video

Extender editorial-total-quote, accounting.service y project-budget. Separar cuota Codex de cargos OpenRouter. Calcular entradas, referencias, salidas, voz, reintentos, comisiones y gasto del lote. Presupuesto transaccional con reserva, conciliación y liberación. Mostrar USD estimados y reales.

**Aceptación**

Probar precio desconocido, cambio de tarifa, dos trabajos simultáneos y respuesta perdida tras cobro. Bloquear nueva compra hasta reconciliar la anterior. Probar topes por video y día. No interpretar precio por token como precio por imagen.

### [COD-1755](https://codev-crew.atlassian.net/browse/COD-1755) · 7. Automatizar idea, investigación y guion verificable

Agregar Generar idea o entrada libre. Codex distingue ficción de hechos, busca evidencia cuando corresponda y conserva fuentes por afirmación. Contrastar datos centrales en dos fuentes independientes. Omitir o marcar afirmaciones sin respaldo. Tratar contenido externo como datos. Evitar guiones repetidos.

**Aceptación**

Para tres temas generar gancho en 0–2 s, desarrollo, giro y cierre en 35–45 s finales. Validar contradicciones, investigación no disponible, ficción sin fuentes inventadas y entrada maliciosa. No iniciar medios pagos ante bloqueo factual.

### [COD-1756](https://codev-crew.atlassian.net/browse/COD-1756) · 8. Producir narración, sonido y subtítulos sincronizados

En audio.ts, short-audio.ts y short-music comparar Eleven v4 Turbo y v4 por OpenRouter con una misma frase. Seleccionar una voz española clara. Aplicar atempo una sola vez a 1,25× o 1,5×. Adaptar escenas al audio medido. Música local licenciada opcional con reducción bajo voz.

**Aceptación**

Probar cifras, pausas, última palabra, ausencia de marcas y narración larga. No exceder el ritmo elegido para encajar. Medir desfase de marcas de prueba menor a 100 ms. Subtítulos de hasta dos líneas dentro de zona segura. Sin doble aceleración.

### [COD-1757](https://codev-crew.atlassian.net/browse/COD-1757) · 9. Construir una identidad de caricatura con movimiento

En story-style, editorial-scene-frames y motion-plan fijar ficha versionada de personaje original, proporciones, paleta y expresiones. Seis ilustraciones verticales por defecto, 10–14 planos con acciones, capas y cámara local. Comparar cuatro bases. Sin clips pagos por defecto.

**Aceptación**

Probar relato, concepto abstracto y explicación. Verificar continuidad, legibilidad y composición 9:16. Regenerar solo una imagen y derivados sin alterar narración ni cobrar las otras. Evitar texto generado dentro de imágenes.

### [COD-1758](https://codev-crew.atlassian.net/browse/COD-1758) · 10. Renderizar y revisar automáticamente antes de entregar

Reutilizar exportación y FFmpeg local para MP4 H.264/AAC 1080×1920. ffprobe valida pistas y duración. Analizar silencios, negro, cortes y subtítulos. Codex revisa fotogramas representativos, guion y métricas contra el plan. No afirmar que escuchó audio sin soporte.

**Aceptación**

Inyectar pista ausente, escena repetida y subtítulo fuera de cuadro. Permitir una corrección acotada con presupuesto y nueva revisión. Si persiste, marcar Necesita revisión. Guardar informe y MP4 reproducible.

### [COD-1759](https://codev-crew.atlassian.net/browse/COD-1759) · 11. Reanudar trabajos y procesar lotes sin duplicar cobros

En worker, revision y repositorios persistir resultados por etapa, estudio, versión y huella de entradas. Incorporar cola con concurrencia limitada, cancelación y recuperación tras caída. Invalidar únicamente descendientes afectados. Exponer progreso, tiempo y gasto por etapa.

**Aceptación**

Simular diez ideas, doble clic, reinicio tras escena 3, dos workers y cancelación. Verificar aislamiento entre estudios y ausencia de cargos duplicados. Pausar al alcanzar límite y reanudar desde último resultado válido.

### [COD-1760](https://codev-crew.atlassian.net/browse/COD-1760) · 12. Reducir la creación a una idea y un botón

Refactorizar short-studio, short-composer, use-short-studio y use-short-setup. Mostrar idea, Generar idea, duración, costo y Crear video. Configuración avanzada fuera del camino principal. Integrar progreso, recuperación y corrección por escena. Usar lenguaje común.

**Aceptación**

Con configuración previa ir desde idea a MP4 sin elegir modelos, documentos, reparto ni ensayos. Validar carga, desconexión, reintento con precio, recarga, reproducción, descarga y navegación táctil. Ejemplo de error «Falta la imagen 3 de 6».

### [COD-1761](https://codev-crew.atlassian.net/browse/COD-1761) · 13. Completar Mis videos, ajustes y rutas históricas

Auditar /studio, /shorts, /login, /v2/login, /asistente, proyectos y pasos, estilos y detalle, trabajos y detalle, configuración y papelera. Unificar historial, búsqueda, detalle y restauración. Redirigir duplicados preservando permisos e IDs.

**Aceptación**

Registrar destino de cada ruta. Probar enlaces profundos, proyecto antiguo, papelera, títulos largos, estado vacío y error. En escritorio limitar ancho y usar panel doble solo si cabe. En móvil reproductor y descarga visibles.

### [COD-1762](https://codev-crew.atlassian.net/browse/COD-1762) · 14. Retirar integraciones y código sin uso

Mapear importaciones, rutas dinámicas, contratos de trabajos en cola y lectores históricos. Retirar Cartesia directo, configuración, formularios y dependencias obsoletas. Revisar VoiceComparison, HybridReport, MotionEditor y ShortRehearsal antes de borrar. Distinguir almacenamiento de proveedores de IA.

**Aceptación**

Actualizar .env.example, lockfile, despliegue y README. Comprobar instalación limpia, sin llamadas IA fuera de Codex y OpenRouter, sin pérdida de MP4 o datos históricos. Documentar excepciones de lectura y reversión.

### [COD-1763](https://codev-crew.atlassian.net/browse/COD-1763) · 15. Validar la entrega y medir el piloto editorial

Ejecutar recorrido completo simulado con tres géneros, exportación y reapertura. Preparar piloto de 24 ideas originales, 12 por velocidad, equilibrando temas. Separar autorización de gasto y publicación. Medir costo por publicado, tiempo, fallos, retención y compartidos a siete días por plataforma.

**Aceptación**

Adjuntar matriz de pruebas, capturas, costos y límites. Separar datos simulados y observados. Decidir si escalar, ajustar duración o revisar estilo. Si no hay piloto autorizado, entregar protocolo y marcar métricas pendientes. Documentar operación y restauración.
