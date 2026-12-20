# Voz editorial y continuidad: El bondi de la tormenta

## Causa comprobada

Lectura de la tarjeta `cmxgcrusb00089ov0jtn3qkj5`: el único trabajo `67da1d31-2092-4161-a198-3f02c27efd22` terminó en Guion. Voz, revisión de audio, imágenes y montaje no tenían versión activa. La creación editorial agenda deliberadamente hasta Guion para revisión; no había un intento de síntesis fallido. La colección confundía el éxito de ese trabajo parcial con un video listo. `VoiceEditor` consultaba siempre `/api/voces` (Cartesia) aunque los parámetros guardados fueran OpenRouter.

Ahora la tarjeta muestra **Etapa lista · video pendiente** y ofrece **Generar / reanudar solo Voz**. La selección agenda Voz/Revisión de audio pendientes y reutiliza Guion válido, incluidas correcciones de bloques, sin generar imágenes ni montaje. Cambiar origen, brief o indicaciones reales sigue invalidando dependencias. El editor OpenRouter separa modelo y voz y consulta su propio catálogo; guardar una selección la marca manual. Cartesia mantiene su editor y proveedor opcionales.

Codex puede devolver metadata separada `voz_principal.genero` de protagonista/narrador principal. Automática resuelve mujer→Sarah, varón→George; no infiere por nombre o profesión. Manual prevalece; audio previo conserva selección. Sin metadata explícita se conserva la voz guardada. No se migra ni reescribe el guion histórico para añadir ese dato. El proveedor comprueba disponibilidad sin fallback silencioso a Cartesia. La tarjeta real del Bondi conserva Sarah/Turbo y el límite USD 1; no recibe la excepción del Ascensor.

## Pasos en la misma tarjeta

1. En `/shorts`, abrir **El bondi de la tormenta** → **Editar y regenerar este short** → **Guion**.
2. Guardar Bloque 4: «Le devolví la billetera. Me abrió la puerta para que subiera.» Guardar Bloque 5: «¿Adónde iba? A la parada de atrás. Me olvidé el paraguas.» No hace falta volver a redactar todo con Codex.
3. En **Acción y continuidad por plano**, corregir objeto, acción y reacción. El documento/caja incorrectos aparecen también en planos anteriores: S001 paraguas rojo, S002 billetera recogida y paraguas dejado en el refugio, S003 billetera levantada, S004 billetera devuelta, S005 paraguas rojo olvidado. Guardar cada dirección. Estos campos son datos editoriales; no envían solicitudes a proveedores. Los planos cambiados tendrán otra huella visual y exigirán bases vigentes.
4. En **Voz**, comprobar Eleven v4 Turbo/Sarah. **Consultar catálogo de OpenRouter** solo lee el catálogo. Para fijar otra voz, seleccionarla y **Guardar voz manual**.
5. Pulsar **Generar / reanudar solo Voz** en esa pestaña o en el detalle de Short Studio. Esta sí es una acción de síntesis real cuando el servidor está en modo live; quedará para Matías/Dot. Al terminar habrá reproductor y marcas; usar **Actualizar bases · sin generar** para cargar los tiempos reales antes de cotizar las imágenes.

No pulsar **Generar video** ni **Regenerar solo guion** para aplicar estas correcciones puntuales. El guardado conserva tarjeta, historia y exportaciones. Las correcciones viven en parámetros versionables; el documento bruto histórico de Guion se conserva, y el editor muestra las correcciones guardadas. Voz y el plan editorial usan los textos y direcciones efectivos.

## Evidencia técnica

- `node --import tsx --test pruebas/shorts/editorial-voice-resume.test.ts pruebas/shorts/openrouter-voice-presentation.test.ts pruebas/shorts/editorial-timeline.test.ts pruebas/shorts/project-budget-grant.test.ts`: 10 pruebas aprobadas.
- Integración con PostgreSQL desechable y síntesis fixture: creación editorial, Guion, edición puntual, selección manual George/Turbo, Solo Voz/Revisión, mismo ID y una tarjeta, Guion anterior intacto, texto completo corregido y acción Billetera en la línea temporal. Sin versiones de Assets/Render ni costos reales.
- `pnpm typecheck`: aprobado. ESLint focalizado: sin errores; una advertencia existente por `img` histórico.
- Navegador integrado en 3000: estado parcial, CTA Solo Voz, modelo/voz OpenRouter y campos de continuidad visibles. No se guardaron cambios ni se activó síntesis en la tarjeta real.

Pendiente: escuchar síntesis real y validar duración/entonación/sincronía con el servicio. Las pruebas no afirman validar una voz real ni un video final.
