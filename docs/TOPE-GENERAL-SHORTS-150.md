# Tope general acumulado USD 1,50

Autorizado por Matías el 10/12/2026 para todos los shorts sujetos al tope estándar, incluidos proyectos existentes. `DEFAULT_SHORT_BUDGET_USD` en `src/server/config/project-budget-grants.ts` es la única cifra estándar: `1.50000000`. Los alias históricos `SHORT_CAP_USD` y `OPENROUTER_SHORT_CAP` referencian esa constante. La política por proyecto sigue aplicando primero excepciones explícitas: el Ascensor conserva su máximo acumulado fijo de USD 2,2858 y su reserva/autorización previa.

No se migran ni reescriben parámetros, costos, operaciones, gastos inciertos o reservas de las tarjetas. Cotización, vistas de presupuesto y reserva del worker consultan la misma política. La UI muestra el límite devuelto por el servidor. El cambio no modifica el límite de la cuenta OpenRouter ni su saldo.

## Verificación real sin generación

En el QR, consulta GET real de precios a las 15:31 de Buenos Aires: comprometido USD 0,00724; siete bases USD 0,126; siete clips a 720p USD 1,12; pendiente USD 1,246; acumulado previsto **USD 1,25324**, dentro del máximo **USD 1,50**. Saldo antes de generar USD 1,49276; margen tras el plan estimado USD 0,24676. Los precios se vuelven a comprobar al ejecutar.

La misma respuesta se comprobó desde el navegador integrado en `127.0.0.1:3000/shorts`: **Opción cotizada 720p · guardada 720p**, siete clips, máximo 1,50000000, total acumulado 1,25324000, **Dentro del saldo**. Solo se pulsó **Cotizar corrección completa · sin cobrar**. No se aplicó otro perfil ni se generó contenido.

Se revisaron nombres de variables en `.env`, `.env.example` y `compose.yaml`: no había variables de presupuesto que fijaran USD 1. No se editaron esos archivos ni secretos. No quedan cifras estándar USD 1 en las rutas activas de presupuesto de servidor/UI.

Durante la comprobación los procesos dev no estaban activos. Tras confirmar que la cola completa estaba vacía, se inició una sola instancia de `pnpm dev`, con web en 3000 y worker `32912`, revisión `9a85e7b3ea9f`. No se interrumpieron trabajos ni se añadieron generaciones. Ambos procesos cargaron la nueva política.

## Pruebas

- `node --import tsx --test pruebas/shorts/project-budget-grant.test.ts pruebas/shorts/editorial-frame.test.ts`: 9 aprobadas. Igualdad exacta en 1,50, exceso mínimo, proyectos existentes, reservas inciertas previas sin reiniciar ni duplicar costos, alias con fuente única, límite explícito y excepción Ascensor intactos.
- `node --import tsx --test pruebas/shorts/editorial-voice-resume.test.ts`: 2 aprobadas, integración con base desechable y proveedores controlados; voz manual George/Turbo y guion preservados.
- Typecheck y ESLint focalizado aprobados.

La generación real posterior queda a cargo de Matías/Dot: recargar la tarjeta, conservar **Perfil guardado** (720p), cotizar el total y continuar las bases y sus clips. No hace falta volver a generar Guion ni Voz, ni reiniciar manualmente web/worker mientras esta instancia siga activa.
