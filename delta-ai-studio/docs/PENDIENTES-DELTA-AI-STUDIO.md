# Pendientes de implementación de Delta AI Studio

## Punto de partida y decisiones vigentes

Delta AI Studio ya funciona como una aplicación Next.js con Prisma, PostgreSQL y un worker TypeScript en el mismo repositorio. La auditoría de `29e85a9` en `dev` verificó el build, las migraciones y la importación idempotente sobre PostgreSQL de prueba. También pasaron las suites de las fases 3 a 5, que cubren guion, voz, cola, recuperación, render de MP4 y el ensayo de corte con Nginx. Esas pruebas usaron proveedores simulados.

1. **La app Next vive en `delta-ai-studio/` dentro de este repositorio.** El traslado está en el commit `1c6af30`, se valida desde la carpeta de la app y conserva el nombre de paquete `delta-ai-studio`. El Git y el remoto son los del repositorio padre.
2. **Las imágenes empiezan desde cero.** Configurar un bucket nuevo para el estudio. La importación de imágenes históricas y sus mapas `_r2.json` queda fuera del alcance. Si se conservan proyectos del legado, señalar qué escenas necesitan imágenes nuevas y generarlas únicamente a pedido. Conservar los datos anteriores de PostgreSQL y del legado.
3. **R2 es el almacenamiento persistente de las imágenes nuevas en el VPS.** El disco puede usarse para el render y para recuperar una operación de subida en curso, con límites y limpieza. El MP4 se sirve temporalmente durante una hora y el proyecto conserva guion, voz, ajustes y versiones para exportar otra vez.
4. **Completar el trabajo sobre Next.** Aplicar las convenciones técnicas de `prompt-base-tecnico-y-flujo-de-tickets.md` y el `AGENTS.md` vigente. Omitir el flujo de Jira. Cuando una mejora necesite UI, usar las primitivas shadcn existentes y verificar mobile first, claro y oscuro.

Estado de esta continuación al 1 de diciembre de 2026: el traslado, el almacenamiento nuevo, la recuperación de consumos, la paridad audiovisual y la preparación de despliegue están implementados y verificados con fixtures. Las pruebas contra Cartesia, OpenRouter y el R2 del VPS quedan para cuando se confirmen esas credenciales.

Este documento actualiza el destino de la app y la decisión de imágenes de la [propuesta original](PROPUESTA-MIGRACION-BACKEND-NEXT.md). Empezar sobre el código actual y revisar `git status` antes de editar.

## 1. Validar el traslado a `delta-ai-studio/` — verificado

- Verificar que `src/`, `prisma/`, `public/`, `pruebas/`, `despliegue/next/`, `docs/`, el manifiesto, el lockfile y las configuraciones corresponden a la app trasladada. Revisar los cambios del traslado antes de completar lo pendiente. Confirmar que Git resuelve a la raíz del repositorio padre y que hay una sola app ejecutable.
- Revisar las referencias dependientes del directorio de ejecución. El render ya usa el logo propio en `public/studio-media/delta.png`; comprobar el cierre Delta Labs. La prueba de corte lee los snippets de Nginx con rutas relativas. El fixture Python de fase 2 carga sus módulos desde la carpeta junto al script. Verificar ambos ensayos desde `delta-ai-studio/`. Para consultar el render Python histórico, usar `git show 1c6af30^:pasos/p8_render.py`. [Render actual](../src/server/pipeline/render.ts) · [Prueba de corte](../pruebas/fase5/cutover.test.ts) · [Fixture legado](../pruebas/fase2/crear_fixture.py).
- Reinstalar con el lockfile y regenerar las salidas desde la carpeta nueva. Verificar que Git ignore los `.env` reales, datos locales, medios de trabajo, `.next/`, `next-env.d.ts` y el cliente generado de Prisma. Leer el `AGENTS.md` aplicable y los docs del Next instalado antes de editar código.
- Alinear las guías activas, los comandos de desarrollo y el despliegue. Las unidades de systemd ya apuntan a `/opt/delta-ai-studio/current/delta-ai-studio` para un checkout en `/opt/delta-ai-studio/current`. Verificar que la versión desplegada incluya los assets, el worker y las dependencias de ejecución, y que ambos procesos compartan las raíces de medios y exportación.

**Criterio de aceptación.** Desde la raíz de Git, `cd delta-ai-studio` permite ejecutar `pnpm install --frozen-lockfile`, `pnpm db:deploy` contra PostgreSQL de prueba, `pnpm check` y `pnpm dev`. Salud responde con ambos procesos levantados. Las suites migradas y el cierre del MP4 funcionan desde la nueva carpeta. La app pertenece al Git padre.

## 2. Configurar R2 para las imágenes nuevas — implementado y verificado

Web y worker leen los mismos nombres. Usar valores del bucket de prueba o del VPS provistos por el operador. El archivo de ejemplo lleva este bloque con valores vacíos.

```dotenv
R2_ENDPOINT=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
R2_BUCKET_NAME=
R2_PUBLIC_URL=
```

- `R2_ENDPOINT` es el endpoint S3. `R2_PUBLIC_URL` es opcional y puede quedar vacía para el bucket privado recomendado. Consumir exactamente los cinco nombres de este documento; no agregar una variable de ID de cuenta. Servir imágenes privadas mediante el acceso autenticado del estudio. Una configuración parcial debe dar un diagnóstico claro. El modo local sin R2 puede seguir disponible para desarrollo. [Adaptador actual](../src/server/storage/r2.ts).
- El almacenamiento de imágenes nuevas debe quedar en R2. Mantener la copia local solo durante una subida pendiente, o si una referencia local todavía la necesita. Aplicar esta regla a imágenes generadas y a referencias subidas manualmente. Conservar los assets de marca propios de la app. [Generación](../src/server/pipeline/images.ts) · [Carga de referencias](../src/server/services/visual.service.ts).
- Hacer recuperable el intervalo entre el cargo al proveedor y la confirmación de R2 con un archivo de recuperación acotado por tiempo y espacio y una clave de objeto determinista. Al limpiar, preservar las referencias locales todavía usadas. Si el resultado de una operación paga se desconoce y ya no hay archivo recuperable, llevarla a revisión. Mantener el vencimiento del MP4 y medir el espacio ocupado por los intermedios del render.

**Criterio de aceptación.** Probar subida de referencia, generación, lectura autenticada y render contra el servidor S3 simulado. Forzar un fallo de subida y comprobar que el reintento reutiliza la imagen y el cargo. Tras una subida exitosa, confirmar que la imagen sigue visible y se puede volver a renderizar con la etapa local eliminada. Verificar la expiración del MP4 y que las exportaciones quedan fuera de R2.

## 3. Cerrar la recuperación de operaciones con consumo incierto — implementado y verificado

Agregar una herramienta de operador para listar operaciones en revisión por proyecto, consultar su estado y registrar la resolución. Diferenciar cargo confirmado, rechazo confirmado y resultado aún incierto. Si el proveedor confirmó el cargo, registrar o conciliar el costo una sola vez y reutilizar el resultado si está disponible. Habilitar un reintento solo cuando el operador haya resuelto el estado y la política de la operación lo permita. Usar transacciones, autorización y auditoría. La operación debe ser idempotente y quedar trazable sin mostrar secretos. [Contabilidad y bloqueo](../src/server/repository/accounting.repository.ts) · [Estados del worker](../src/server/repository/job.repository.ts).

**Criterio de aceptación.** Simular una caída durante Cartesia u OpenRouter. Comprobar que la cola evita una segunda llamada automática, que el operador puede resolver la incidencia con evidencia y que ejecutar la resolución dos veces no duplica cargos ni desbloquea otros proyectos.

## 4. Completar la paridad funcional que afecta la producción de contenido — implementado y verificado

1. **Animación por escena.** Comparar el render de Next con el legado y portar el movimiento y las transiciones avanzadas que se usan en los estilos del estudio. Preservar duración, marcas de voz, subtítulos, mezcla y cierre Delta Labs. Validar un video vertical con el mismo material en ambos motores mediante fotogramas comparables y FFprobe. Para leer el render histórico usar `git show 1c6af30^:pasos/p8_render.py`; el archivo ya no vive en el árbol actual. [Render Next](../src/server/pipeline/render.ts).
2. **Creación y edición de estilos.** Completar el alta, el buzón de imágenes y la regeneración parcial de estilos light. Recuperar la biblioteca de moodboards compartida y su uso en proyectos del mismo estudio. Mantener la posibilidad de aprobar y reutilizar recursos sin volver a pagar por imágenes vigentes. [Matriz de contratos](MATRIZ-CONTRATOS-BACKEND.md#fase-4-imágenes-edición-render-y-entrega).
3. **Sonido y estadísticas.** Revisar y completar los flujos que quedaron fuera, incluidos los catálogos Jamendo/Freesound y el historial de estadísticas anterior al worker Next. Preservar los valores históricos que tengan un destino equivalente y documentar las diferencias que sigan abiertas. [Paridad pendiente](CORTE-BACKEND-NEXT.md#ensayo-reproducible).

**Criterio de aceptación.** Validar la creación de un estilo desde cero y generar un video vertical usando su voz, referencias, movimiento y sonido. Regenerar una sola parte y comprobar qué versiones, imágenes y cargos quedan vigentes. Pasar pruebas visuales en móvil y escritorio cuando se expongan estos controles en la UI.

## 5. Preparar una instalación nueva y el piloto del VPS — preparado; prueba real pendiente de credenciales

- Agregar un comando de alta de operador que cree la primera cuenta y su estudio sobre una base vacía. Usar entrada de contraseña que no quede impresa en la línea de comando ni en logs. Validar duplicados, inicio de sesión y separación de datos. Mantener el importador SQLite disponible para los datos que sí se decida conservar. [Acceso e importación](PERSISTENCIA-E-IMPORTACION-NEXT.md).
- Ejecutar `pnpm check` y `test:phase2` a `test:phase6` desde `delta-ai-studio/` sobre datos descartables. El recorrido HTTP de fase 2 y el de navegador de fase 6 ya se validaron con su origen configurado; los resultados quedan registrados en la evidencia de cierre.
- Con las credenciales de desarrollo confirmadas por el usuario, ejecutar en el VPS un video corto con su sesión de Codex, la voz real de Cartesia, OpenRouter y R2. Comprobar en HTTPS el acceso privado, progreso SSE, descarga por rangos, vencimiento del MP4 y limpieza. Registrar proveedor, duración, resultado y costo observado. Antes de esa confirmación, completar las pruebas con fixtures.

**Criterio de aceptación.** Un VPS limpio levanta Next, el worker y PostgreSQL con sus migraciones. La cuenta inicial puede entrar y producir una pieza. El piloto confirma que el MP4 se descarga, que la imagen queda en R2 y que el disco recupera el espacio temporal.

## Evidencia de cierre con fixtures

- `git rev-parse --show-toplevel` confirma el repositorio padre y `delta-ai-studio/` contiene la única app Next y su lockfile. Las rutas de ejecución del render, las pruebas, el importador y las unidades de systemd apuntan al destino trasladado.
- `prisma migrate diff` generó `20261201082146_shared_moodboard` a partir del esquema previo y el esquema actual; no se modificó la base local. Las suites de fixtures anteriores aplicaron el mismo cambio bajo el nombre reemplazado. `pnpm check` pasó lint, TypeScript y build en `.next-fixture`; el build conserva las dos advertencias de trazado dinámico en `src/server/providers/codex.ts`.
- Las suites de fase 2 a 6 pasan con datos descartables y proveedores simulados. Fase 4 además cubre bucket R2 simulado, recuperación de imágenes, miniaturas privadas, propuestas por eje, aprobación parcial, invalidación de escenas y reutilización del banco desde otro proyecto.
- La instalación y las unidades de systemd quedaron preparadas en `despliegue/next/README.md`. No se hizo ninguna llamada a proveedores reales ni se desplegó en el VPS; se hará después de la confirmación de credenciales.

## Mensaje para iniciar el próximo chat

> Continuá con `delta-ai-studio/docs/PENDIENTES-DELTA-AI-STUDIO.md`. Primero verificá el traslado de Next a `delta-ai-studio/` dentro del mismo Git y corregí las rutas que sigan apuntando a la raíz anterior. Las imágenes empiezan desde cero en un bucket R2 nuevo. Mantené exactamente los cinco nombres de variables del documento, con sus valores fuera de Git, y resolvé el almacenamiento duplicado. Luego completá la recuperación de consumos, la paridad audiovisual y la preparación del VPS en el orden del plan. Usá las convenciones técnicas adjuntas y los fixtures de desarrollo para validar. Hacé las pruebas con proveedores reales después de que confirme las credenciales. Trabajamos sin Jira.
