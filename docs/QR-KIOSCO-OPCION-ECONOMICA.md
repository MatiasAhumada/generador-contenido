# Siete planos del QR dentro de USD 1

Se añadió una opción explícita por tarjeta: **480p económico · Grok Lite · mismos planos y voz**. Conserva siete imágenes individuales, siete clips de cinco segundos, el guion y la voz ya guardados y las fronteras de corte de los parlamentos reales. No reagrupa la historia ni cambia a imágenes estáticas. El origen tiene menos detalle que 720p; reescalar la exportación no recupera ese detalle. La calidad visual y la actuación requieren la prueba real posterior.

No se cambió el límite acumulado de USD 1 ni se aplicó la excepción del Ascensor. El perfil inicial e históricos siguen en 720p. Cambiarlo exige **Aplicar** en esa tarjeta; cotizar no guarda ajustes ni reserva costos.

## Cotización real de solo lectura

El 10/12/2026 a las 15:19 de Buenos Aires se consultaron los catálogos reales de OpenRouter, sin crear imágenes, clips o voz:

| Concepto | 720p | 480p |
| --- | ---: | ---: |
| Voz ya comprometida | 0,00724 | 0,00724 |
| Siete imágenes individuales con continuidad | 0,126 | 0,126 |
| Siete clips | 1,12 | 0,77 |
| Pendiente | 1,246 | 0,896 |
| Acumulado estimado USD | **1,25324** | **0,90324** |

480p deja un margen estimado de USD 0,09676. No incluye futuros reintentos. El endpoint confirmó Grok Imagine Video 1.5 Lite, 9:16, cinco segundos, primer fotograma y precio completo: 2 centavos por segundo de salida + 1 centavo por imagen inicial = USD 0,11 por clip. Las bases mantienen Seedream 5.0 Flash a 1K; no se cambia el modelo de imagen ni la voz George/Turbo.

La consulta del catálogo general también mostró opciones cuya tarifa menor no acreditaba el contrato actual completo: Mis­chief no ofrece 9:16; modelos con precio por tokens no dan un total seguro con la información usada; Veo Lite ofrece 4/6/8 s en vez del contrato actual de cinco segundos. No se sustituyó el modelo ni se asumió que otra tarifa mínima incluyera la imagen inicial. La alternativa implementada conserva el motor ya integrado y hace explícita la reducción de resolución.

Evidencia local: `.local/qr-quote-720p.json` y `.local/qr-quote-480p.json`, ambas `simulated: false`. La misma consulta 480p se verificó desde el navegador integrado de `/shorts`, mostrando **Opción cotizada 480p · guardada 720p** y **Total acumulado previsto USD 0.90324000**.

## Uso desde Short Studio

1. Recargar `/shorts` y abrir **El QR del kiosco**.
2. En **Cotización completa → Resolución de origen de los clips**, elegir **480p económico**.
3. Pulsar **Cotizar corrección completa · sin cobrar** y revisar total acumulado/saldo. Sigue vigente el máximo USD 1.
4. Pulsar **Aplicar 480p a esta tarjeta · sin generar**. Guarda solo el parámetro visual, sin síntesis. El servidor vuelve a cotizar y rechaza perfiles que no entren en el saldo.
5. Cotizar/generar/revisar/aprobar S001–S007 en orden para continuidad; después **Animar planos aprobados y montar**. No usar Regenerar solo guion ni Solo Voz para esta corrección.

Los pasos 4–5 quedaron para Matías/Dot en la tarjeta real. En esta implementación no se aplicó el perfil al proyecto real ni se generó contenido pago.

## Ejecución, reanudación y pruebas

El perfil persiste en parámetros de Imágenes; participa en firmas y claves de operación de clips editoriales. 720p conserva las claves históricas. Guion/Voz no dependen de ese parámetro. Cotización, worker y POST de video usan la resolución elegida; no se reutiliza una cotización de otra resolución. Los costos consumidos o inciertos permanecen acumulados y las reservas se verifican antes del envío. Cambiar perfil no borra materiales previos.

`node --import tsx --test pruebas/shorts/editorial-video-profile.test.ts pruebas/shorts/editorial-voice-resume.test.ts`: **5 pruebas aprobadas**. Incluyen el presupuesto exacto de siete planos, bloqueo por capacidad/precio/saldo, idempotencia histórica y por resolución, base PostgreSQL desechable con aplicación del perfil, conservación de guion/audio y planificación visual sin repetir Voz. El POST de transporte se interceptó con un adaptador simulado: verificó 480p/5s/9:16, imagen inicial y `generate_audio:false`; no fue una solicitud real al proveedor.

Typecheck y ESLint focalizado aprobados. El navegador integrado verificó selector, cotización real y botón de aplicar; no ejecutó el botón de aplicar sobre la tarjeta real. No se generó video fuera de la aplicación. No se probaron actuación ni legibilidad finales con un clip real.

Web seguía en 3000 y el worker se recargó automáticamente después de cambiar las fuentes. No hace falta reiniciar manualmente; sí recargar la pestaña para ver el selector.
