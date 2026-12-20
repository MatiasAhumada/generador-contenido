# Reanudar el fotograma en la misma tarjeta

Revisión de servidor/UI: `editorial-retry-v2`. Verificada por HTTP en puerto 3000, encabezado `X-Short-Studio-Revision`, incluso en respuesta 401 sin sesión. No se reinició el servidor ni se lanzó trabajo real.

En la tarjeta real Barbería 10:30:

1. Abrir el detalle. Si figura NO_LOCAL_RESULT, usar **Iniciar nuevo intento**. Esto solo cotiza, no genera.
2. Revisar precio nuevo, consumo/reservas anteriores y saldo bajo USD 1. El histórico USD 0.018 sigue reservado.
3. **Confirmar nuevo intento** consume una cotización de 60 s y crea otro ID. La transacción bloquea confirmaciones repetidas y conserva el histórico como incierto/ARCHIVADO_NO_RECUPERABLE. No se vuelve a enviar aquel intento. Un envío reciente y un blob recuperable impiden abandonarlo.
4. El resultado queda en revisión, nunca aprobado automáticamente. Si la UI pierde la respuesta, reabrir antes de actuar. Recuperar sin reenviar consulta checksum/resguardo local privado por ID. R2 caído no obliga a regenerar: el artefacto local privado queda vinculado y visible.
5. **Regenerar solo guion** programa únicamente Guion con modo todo y conserva reservas/fotograma/exportaciones. El monitor refresca el detalle al terminar para mostrar el texto nuevo. No verifica ni aprueba duración o voz.

QA ejecutada desde /shorts en :3139, cuenta sintética y base delta_frontend_qa_stories_1208: histórico incierto -> Recuperar sin reenviar/NO_LOCAL_RESULT -> cotización mostrando reserva 0.018 y saldo 0.982 -> doble clic Confirmar -> un ID nuevo guardado y visible. El histórico se comprobó en DB, sin borrarlo, y la propuesta quedó consumida. La imagen simulada es una placa neutra, no evidencia de estilo ni imagen real. Regenerar solo guion guardó el diálogo nuevo visible; DB confirmó steps=[guion]. Reserva sintética adicional causó rechazo por USD 1 con mensaje accionable antes del envío; se retiró esa reserva artificial al terminar.

Verificaciones: typecheck aprobado; cinco tests focalizados aprobados (precio, persistencia, exactamente 1 USD/exceso, deduplicación del consumo, envío reciente/resguardo recuperable); ESLint focalizado sin errores, advertencia de img sin optimización. No se ejecutó síntesis, clip, MP4 ni solicitud de imagen real.

Límites: no se provocó una caída real/simulada de R2 o disco en esta ronda; recuperación de un archivo tras caída de base no se probó desde UI; doble activación se probó en UI y con confirmación consumida, no con carga distribuida. La causa del 500 histórico no es recuperable del registro antiguo. El guion real, imagen real y duración/voz siguen para QA de Matías y Dot; la animación paga permanece deshabilitada.
