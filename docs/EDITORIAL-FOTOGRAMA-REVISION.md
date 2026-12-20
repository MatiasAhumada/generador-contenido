# Fotograma editorial y revisión

Los shorts nuevos de cómic guardan `editorial_fotograma_v1`. El alta desde /shorts ejecuta ingesta/brief/guion; no llama voz, imágenes o render completo. El detalle ofrece Generar fotograma y Aprobar dibujo. Los proyectos históricos conservan su modo.

El servicio `editorial-frame.service.ts` genera una imagen 9:16 sin referencias subidas, usando idea y dirección guardadas. Consulta el endpoint de capacidades y precio existente, exige precio conocido <= USD 0.05, registra el envío antes de la llamada y no repite el intento real de este ensayo. La imagen queda como artefacto privado del proyecto; conserva checksum, modelo, ID, estimación y costo devuelto (o null). La aprobación exige el ID vigente. Regenerar crea otra identidad sin aprobar automáticamente.

No está completado el envío de animación: la acción exige aprobación y consulta capacidades, pero el envío pago está deshabilitado explícitamente durante el ensayo. No se usa el renderer procedural como reemplazo. Assets/render y el antiguo endpoint de preview rechazan este modo hasta disponer de un clip condicionado. Falta conectar envío/polling persistido al checksum aprobado y comprobarlo con transporte simulado.

QA 2026-12-08: entorno aislado http://127.0.0.1:3139/shorts, tarjeta `en_la_barberia_dos_clientes_muestran_sus_reservas_de_las_10_30_el_barbero_de_bigote_y_delantal_ladr`. Alta por botón Generar, detalle, Generar fotograma y Aprobar dibujo. Guion e imagen simulados; la imagen es una placa neutra rotulada SIMULADO y no acredita estilo. No se hizo solicitud paga ni imagen real, clip, voz o render completo. Typecheck aprobado; dos tests focalizados de cotización y persistencia aprobados. ESLint sin errores, advertencia de img sin optimización.

Para revisar: abrir esa tarjeta en el entorno aislado y ver el estado aprobado. Para imagen real falta una tarjeta del modo nuevo en el entorno con credencial real y el preflight de precio verificable; no hay costo real observado en esta prueba. No interpretar el precio simulado de cero como cotización del proveedor.
