# Flujo automático desde una idea

Short Studio crea proyectos nuevos con `flujo_idea_v2`. La pantalla de alta pide una idea y muestra la voz automática como opción predeterminada; la elección manual de Cartesia queda en «Voz». Codex y Cartesia son las conexiones necesarias para este modo. OpenRouter permanece disponible para proyectos anteriores, pero el montaje local de caricaturas no lo llama.

Al pulsar **Generar**, el servidor guarda la voz elegida y encola ingesta, brief, guion, voz, revisión, assets, composición y render. Codex devuelve guion y dirección estructurada: personajes con IDs persistentes y escenas con reparto, acción, reacción, escenografía, objeto y cambio de estado. Las escenas admiten de dos a doce planos por límite de recursos, sin cuota fija de palabras. En modo fixture la barbería tiene tres personajes y cuatro planos para probar el recorrido completo sin proveedores externos.

Los assets nuevos son SVG locales dibujados en fotogramas. El compositor anima cuerpos, brazos, miradas y utilería por separado del fondo. Verifica movimiento antes de marcar el montaje listo. Si la voz necesita más tiempo que el objetivo, redistribuye las tomas y puede ampliar la duración final; no recorta frases. Las firmas de voz incluyen texto, modelo, voz, velocidad e idioma para impedir que una regeneración con otra voz reutilice el audio anterior.

Las tarjetas antiguas y sus exportaciones conservan el pipeline previo. El modo nuevo no lee referencias ni elenco del proyecto al generar assets; la ruta nueva de creación tampoco admite fotos de entrada. No hay migración ni borrado de objetos de R2.

## Verificación técnica

```powershell
node --import tsx --test pruebas/shorts/automatic-flow.test.ts
pnpm typecheck
```

La prueba usa una base local descartable, Cartesia y Codex simulados y FFmpeg local. Comprueba la creación sin clave de OpenRouter, voz automática y manual, cuatro escenas, MP4 y ausencia de eventos de costo real. También verifica una locución más extensa que 30 segundos sin pérdida de la última frase. La muestra visual local está en `.local/automatic-demo/barberia-5s.mp4`.

La revisión del rig dejó una segunda muestra en `.local/automatic-demo/barberia-5s-brazos-v2.mp4`, junto al original. Usa un brazo izquierdo y uno derecho por personaje; el móvil va anclado a la mano derecha. En la toma de barbería, los clientes muestran 10:30 y el barbero reacciona. El test `pruebas/shorts/cartoon-rig.test.ts` cubre la pose neutral y el gesto. FFprobe confirmó 120 marcas de tiempo únicas en 5 segundos a 24 fps; FFmpeg conservó 106 cuadros tras `mpdecimate` (el original conservaba 31 de 60 a 12 fps). Son medidas técnicas de esa muestra, no una evaluación editorial de la actuación.

## Dirección por escena

La dirección nueva de Codex se guarda en el guion y en cada asset de escena. Cada plano especifica escenografía (tipo y ubicación), utilería soportada, ritmo de anticipación/acción/reacción/cierre, plano de cámara, foco, movimiento, momento e intensidad, además de corte y subtítulos. El renderer usa esos datos: la cámara puede quedarse fija, acercarse a un foco presente o panear hacia un personaje lateral; el cuerpo y la utilería se mueven aun con cámara fija. El zoom máximo se acota para mantener caras y objetos dentro del formato vertical. El compositor conserva el corte elegido; «fundido» se representa como una entrada breve desde negro.

El repertorio local actual es explícito: espejo, mostrador, estante, ventana, puerta, mesa, planta y reloj para la locación; agenda, teléfono, caja, documento y pantalla para la acción. El esquema rechaza focos y movimientos imposibles. Las escenas guardadas antes de esta ampliación conservan su render anterior.

La respuesta estructurada de Codex exige `movil` en cada integrante del elenco: texto breve o `null`. Antes de guardar un guion nuevo, el servidor conserva una dirección ya válida y corrige determinísticamente solo relaciones de tiempos y cámara dentro de cada plano de cinco segundos. Ordena anticipación, acción, reacción y cierre con una separación mínima; apaga una cámara fija con intensidad contradictoria, convierte movimiento de intensidad cero en cámara fija, y cambia un paneo o foco que no puede materializarse a una opción presente. Registra las correcciones por escena en `ajustes_direccion`. Si faltan campos, reparto o utilería esenciales, falla Guion con un mensaje accionable. Una historia ficticia puede usar la búsqueda de Codex sin exigir una búsqueda como condición para guardar el guion.

Dos fixtures locales permiten comparar decisiones sin proveedores: `.local/automatic-demo/direccion-barberia-abierto-5s.mp4` mantiene el plano abierto sobre tres personajes y la agenda; `.local/automatic-demo/direccion-taller-detalle-5s.mp4` acerca la cámara al teléfono junto a la técnica. Ambos son 360×640, 24 fps y 5 s. La prueba `pruebas/shorts/cartoon-direction.test.ts` valida dirección distinta, fotogramas distintos, cámara efectiva y acción con la cámara neutralizada. Son ensayos de capacidad del motor, no calidad final de Codex real.

## Límites actuales

- El motor local usa formas SVG y un conjunto acotado de gestos/props. Puede dirigir reparto y acciones distintas, pero no produce por sí solo actuación orgánica detallada ni identidad ilustrada compleja. La calidad visual final requiere QA editorial.
- La muestra de cinco segundos no tiene voz porque valida el render de capas. La prueba integral de treinta segundos usa voz sintética fixture.
- No se realizó una generación real con la sesión de Codex ni con Cartesia durante esta implementación. El esquema de respuesta se valida estrictamente antes de guardar el guion.
- La sesión actual no expuso el navegador integrado (`iab` no disponible); la entrada de alta se verificó mediante el mismo servicio de creación y worker, y la ruta `/shorts` respondió HTTP 200 en `:3000`. Falta la comprobación manual del botón y reproducción en el navegador integrado.
