# Ensayo del kiosco integrado a Short Studio

La copia local **El QR del kiosco · ensayo 30 s por voz** está integrada al detalle de Short Studio:

`http://127.0.0.1:3000/shorts?proyecto=el_qr_del_kiosco_ensayo_30_s_por_voz`

El original conserva ID, guion, voz, bases, clips y exportación. La copia referencia esos materiales privados y añade recortes locales; no crea jobs, operaciones pagas ni exportaciones. Puede enviarse a Papelera para revertirla. `pnpm rehearsal:qr` la prepara o reutiliza la existente sin regenerar.

El reproductor usa el WAV guardado de George / Eleven Turbo como reloj único de 30 s. Corta en inicios/finales de palabras reales y compone subtítulos por esas marcas. La apertura reutiliza 1,72 s del clip S004 a velocidad original; el resto anima capas SVG dentro de la app. Personajes, pelo y ropa vienen exclusivamente de S007 aprobada; teléfono y bolsa de S004. Los materiales se precargan antes de habilitar reproducción. No hay bucle, retiming, congelado ni silencio añadido. Las pausas originales se cubren con acciones; no se añadieron música ni efectos nuevos.

Es un ensayo de articulación: los bordes, uniones, actuación y legibilidad de pantallas requieren revisión visual. Se inspeccionaron PNG de diagnóstico del mismo componente; no sustituyen la reproducción del navegador ni se presentan como video terminado.

| Plano | Tiempo s | Acción |
| --- | --- | --- |
| P001 | 0–1,720 | Celular de frente, papa bailando |
| P002 | 1,720–3,640 | Kiosquero muestra que no entró el cobro |
| P003 | 3,640–6,207 | Cliente alcanza el alfajor; kiosquero lo retira |
| P004 | 6,207–7,607 | Protesta y giro hacia el paquete |
| P005 | 7,607–9,047 | Escaneo del QR de las papas |
| P006 | 9,047–11,070 | Giro del paquete y evidencia del QR |
| P007 | 11,070–14,808 | «Comprobante» sobre el teléfono con la papa |
| P008 | 14,808–16,968 | Reacción al baile |
| P009 | 16,968–18,863 | Baile y paquete como evidencia |
| P010 | 18,863–21,023 | Explicación del kiosquero |
| P011 | 21,023–23,519 | Ofrece y escanea el QR correcto |
| P012 | 23,519–26,182 | Pago aprobado y comprobación |
| P013 | 26,182–28,182 | Entrega y remate |
| P014 | 28,182–30 | Recoge compra/teléfono y ambos reaccionan |

## Pruebas dirigidas

Cuatro pruebas aprobadas: tres unitarias y una integración de solo lectura sobre la copia real. Verifican WAV de 30 s, 14 cortes contiguos por marcas de proveedor, «comprobante» sobre el teléfono, conservación de Guion/Voz/Revisión, personajes de una misma base por checksum, cambios de poses, cero jobs/costos/exportaciones nuevos y bloqueo de generación/reservas desde el ensayo. Se recuperó el clip guardado (6.661.389 bytes). TypeScript pasó tras regenerar los tipos de Next; ESLint focalizado pasó. Una ejecución durante el reinicio web falló por tipos temporales de `.next/dev/types` y fue repetida.

Desde `delta-ai-studio`: `$env:STUDIO_VERIFY_QR_REHEARSAL='1'` y luego `pnpm test:shorts:rehearsal`. Sin esa variable se omite la consulta de datos reales.

## Costo

Adicional del ensayo: **USD 0**. La base devuelve **USD 1,25324** de consumo/reserva del original, distinto de los ~USD 1,13 indicados. Se conserva su contabilidad. El escenario orientativo de tres bases a USD 0,018, un clip a USD 0,16 y voz a USD 0,00724 suma **USD 0,22124**; no es cotización vigente ni autorización. El contrato económico limita a un clip y controla acumulado contra USD 1,50 o un límite menor autorizado. La copia bloquea generación y no ofrece comprar esa alternativa.

## Pasos de Dot en el navegador integrado

1. Abrir el enlace anterior o `/shorts` y elegir **ensayo 30 s por voz**. El original sigue como tarjeta independiente.
2. Si la compilación en frío demora, usar **Reintentar carga del ensayo · sin generar**. El GET `/api/proyectos/el_qr_del_kiosco_ensayo_30_s_por_voz/ensayo` solo consulta la copia.
3. Pulsar **Reproducir ensayo** y revisar los 30 s completos: papa al inicio, «comprobante» con pantalla comprensible, QR correcto, pago antes de entregar, acciones durante pausas y cierre.
4. Abrir **Revisar cortes y acciones** y saltar a los hitos. Comprobar pausa/reanudación/vuelta al inicio, que audio y clip se detengan juntos y subtítulos acompañen lo que suena.
5. Revisar bordes de recortes, continuidad de pelo/camisas/anteojos y movimiento de brazos/objetos. No usar regeneración para esta prueba.

Se abrió una pestaña integrada nueva, se alcanzó el detalle y se reprodujo el ensayo hasta el final: audio `duration=30`, `currentTime=30`, `ended=true`, `playbackRate=1`, P014 visible. En P009 se observó el audio avanzando y el clip de apertura pausado, con duración original de 5,041667 s y velocidad 1. Pausa en 25,333772 s detuvo ambos; reanudar llegó al cierre. Esto verifica controles y reloj de reproducción, no calidad artística ni evaluación auditiva humana.

La carga en frío sufrió un timeout de Prisma en la consulta de exportaciones: se corrigió la lectura de metadata para no sostener una transacción durante el acceso a disco; las descargas conservan locks. El primer GET del ensayo excedió el timeout del cliente durante compilación; se añadió reintento de consulta sin generación y luego cargó correctamente. No se publicó código ni se renderizó un MP4 fuera de la app.

## Retoma del 11 de diciembre

Se corrigió la búsqueda de tiempo del clip cuando el reproductor está pausado en la apertura; la frontera ahora viene del plan, sin repetir el valor 1,72 en la lógica. Las cuatro pruebas con datos reales volvieron a pasar. TypeScript pasó con `pnpm exec tsc --noEmit -p .local/tsconfig.rehearsal-check.json`, después de `next typegen`: esta configuración revisa fuentes y pruebas con tipos de rutas estables y evita la carrera de archivos temporales de `.next/dev/types` durante el arranque. `git diff --check` focalizado pasó.

ESLint focalizado terminó sin errores. Se reinició el servidor local en el puerto 3000. En esta retoma el navegador integrado agotó su tiempo al navegar y seleccionar la pestaña; no se afirma que el último ajuste de salto pausado haya sido verificado visualmente. La reproducción completa, pausa y reanudación descritas arriba corresponden a la sesión anterior. Dot puede revisar el ajuste abriendo el ensayo y moviendo el control dentro del primer plano con la reproducción pausada.
