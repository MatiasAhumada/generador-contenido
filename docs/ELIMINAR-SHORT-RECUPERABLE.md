# Eliminar shorts de la colección

Cada tarjeta de `/shorts` ofrece **Eliminar short**, siempre visible y con área de interacción de al menos 44 px en móvil. La confirmación identifica el short y ofrece **Cancelar**. Explica la baja recuperable y que no afecta descargas o publicaciones externas. Tras la confirmación del servidor se retira solo esa tarjeta y aparece un enlace a **Papelera**. Desde allí se puede restaurar.

Se reutiliza `DELETE /api/proyectos/[pid]`: sesión, CSRF y alcance de estudio existentes; `moveProjectToTrash` comprueba trabajos pendientes/en ejecución dentro de la transacción del estudio. No se crean rutas de borrado físico ni se eliminan archivos, versiones o costos. La interfaz deshabilita la acción mientras detecta generación activa; el servidor vuelve a comprobarlo aunque la información de la tarjeta esté desactualizada.

Un fallo conserva la tarjeta y muestra el error en la confirmación. El envío tiene bloqueo contra doble activación. La colección retira resultados ya eliminados también de respuestas anteriores de actualización/paginación que lleguen tarde. Si se elimina la tarjeta seleccionada, se limpia su detalle y la selección de la URL.

## Verificación ejecutada

- `node --import tsx --test pruebas/shorts/delete-short.test.tsx`: pasó. Prueba de controles React con transporte simulado: abrir/cancelar sin solicitud, error con tarjeta conservada, bloqueo activo, éxito y doble activación con un solo envío.
- `STUDIO_BROWSER_TEST_ORIGIN=http://127.0.0.1:3147 node --import tsx --test pruebas/shorts/delete-short-http.test.ts`: pasó, contra Next real en base PostgreSQL desechable `delta_delete_qa_*`, cuatro tarjetas sintéticas y proveedores fixture, sin worker de generación.
- HTTP: sin sesión 401, otro estudio 404, sin CSRF 403, generación activa 409. Eliminación correcta, ausencia en dos recargas, demás tarjetas presentes, pasos/costo histórico conservados y restauración a cuatro tarjetas.
- Typecheck y ESLint focalizado aprobados.

El navegador integrado devolvió **Browser is not available: iab** y el inventario no contenía navegadores. Por eso no se ejecutó el clic visual completo ni se comprobó el recorte móvil en navegador. Las pruebas de controles y HTTP no sustituyen esa QA visual. No se usó un navegador externo.

El servidor QA y su base desechable se retiraron al terminar. No se modificaron tarjetas reales, El bondi de la tormenta ni proveedores. No se inició ni detuvo el servidor de 3000; al comprobar al final no tenía listener. Sin llamadas pagas, commits, push o despliegue.

## Repetir la prueba aislada

En una terminal interactiva: `node --import tsx pruebas/fixtures/delete-short-qa.ts`. Crea una base desechable y levanta Next en 3147 con almacenamiento aislado, sin worker. Usuario sintético `qa-delete`, contraseña `fixture-delete-123`. Abrir `/shorts`, cancelar primero y luego confirmar la baja de **Ensayo borrar recuperable**. Recargar y revisar Papelera. **Ensayo activo** debe permanecer bloqueado. No usar 3000 para borrar datos de prueba.

Para la regresión HTTP automatizada, ejecutar el comando anterior de tests sobre un fixture recién creado (sin haber eliminado manualmente la tarjeta de ensayo). Al finalizar, enviar una línea a la terminal del fixture para detenerlo y retirar su base desechable.
