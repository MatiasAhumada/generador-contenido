# Cola y pipeline de guion y voz en Next.js

Desde la raíz, `pnpm dev` arranca Next y el worker. `pnpm dev:web` y
`pnpm dev:worker` permiten arrancarlos por separado. Para el build de producción,
aplicá `pnpm db:deploy` y ejecutá `pnpm start` y `pnpm start:worker` como procesos
supervisados. Instalá las dependencias completas para usar el ejecutor TypeScript.
Los dos procesos necesitan el mismo `DATABASE_URL`, `STUDIO_PROVIDER_MODE` y
`STUDIO_MEDIA_ROOT`. Este último es un directorio absoluto privado compartido para
los artefactos. Pasá la configuración a ambos procesos por entorno o en `.env`.

## Generar desde una idea

Con una sesión autenticada, creá un proyecto con `POST /api/proyectos` y un
cuerpo como `{"nombre":"Una historia","material":"La idea y sus datos de referencia","duracion_objetivo_s":45}`.
Para mutaciones enviá también la cookie y el token de [la sesión CSRF](PERSISTENCIA-E-IMPORTACION-NEXT.md).

- `GET /api/proyectos/{pid}/generar` devuelve las etapas pendientes, la estimación de tiempo y el coste de voz.
- `POST /api/proyectos/{pid}/generar` encola `ingesta`, `brief`, `guion`, `voz` y `revision_audio` según el estado del proyecto. Con `{"tanda":"guion"}` se ejecuta hasta el guion. `Idempotency-Key` permite reenviar la misma solicitud y recuperar su trabajo.
- `GET /api/trabajos/{tid}/eventos` transmite `progreso` y `fin`. Enviá `Last-Event-ID` con el último ID procesado para recuperar el historial posterior. El stream abierto emite latidos cada 15 segundos. Si hay un proxy, desactivá su almacenamiento intermedio para esta ruta.
- `GET /api/trabajos/{tid}` consulta el estado y el resultado. `PATCH` con `{"estado":"cancelado"}` pide la cancelación. Las etapas publicadas conservan sus versiones. Si la síntesis estaba en curso y el proveedor pudo haber cobrado, la consulta devuelve `requiere_revision: true`.
- `POST /api/proyectos/{pid}/voz/previsualizar` devuelve una muestra en el resultado del trabajo. `POST /api/proyectos/{pid}/voz/secciones/{seccion_id}/regrabar` regenera la sección elegida. Sus IDs y marcas se consultan en las salidas de `voz` del proyecto. Se reutiliza el audio de las demás secciones y se ajustan las posiciones posteriores en la pista completa.

`GET /api/ajustes-cli` muestra los modelos y esfuerzos admitidos. El worker guarda
la elección al encolar. La bitácora, las tarifas, el presupuesto y los consumos
se consultan en `/api/proyectos/{pid}/bitacora`, `/api/coste/tarifas` y
`/api/proyectos/{pid}/coste` y sus subrutas.

## Proveedores y recuperación

Para desarrollo reproducible, configurá `STUDIO_PROVIDER_MODE=fixture` en ambos
procesos. El guion y la síntesis se generan localmente, con marcas de palabra y
cargos identificados como simulados. La primera revisión de audio inspecciona
texto y marcas y reutiliza la pista existente. Las estimaciones de duración
del brief usan la cadencia por idioma.

En modo `live`, configurá `STUDIO_PROVIDER_ACCOUNTS` como JSON indexado por el
`Studio.id` interno. La entrada de cada estudio admite `codexHome`, una ruta
absoluta y privada con una sesión activa de Codex CLI, y `cartesiaKey`, la clave
de Cartesia. El operador puede consultar `id` y `ownerId` en `"Studio"` desde su
consola de PostgreSQL. Configurá `tts.usd_por_caracter` para ese estudio con
`PUT /api/coste/tarifas` antes de solicitar audio. El presupuesto del proyecto se
configura en `PUT /api/proyectos/{pid}/coste/presupuesto`.

La cola continúa desde la última etapa publicada tras un reinicio del worker.
La síntesis confirmada conserva un comprobante para reutilizar el PCM y evitar
un segundo cargo. Si el resultado de una llamada es incierto, el trabajo queda
en revisión y las nuevas operaciones de voz del proyecto se bloquean. La
conciliación del consumo con el proveedor requiere intervención del operador.

El operador con rol `admin` consulta `GET /api/operaciones-revision?proyecto=<id>`
y `GET /api/operaciones-revision/<trabajo>/<operacion>`. `PATCH` sobre la
operación recibe `resultado` (`cargo_confirmado`, `rechazo_confirmado` o
`incierto`), `evidencia`, y cuando corresponda `monto_usd` y
`referencia_proveedor`. La API guarda el usuario, la evidencia y el resultado
en una auditoría idempotente sin devolver comprobantes ni secretos. Un cargo
confirmado se registra una sola vez; si conserva el resultado, la cola reanuda
esa operación. Si no, el trabajo queda fallido y evita repetir el cargo. El
reintento automático requiere rechazo confirmado y disponibilidad de intentos.

## Verificación local

Usá una base PostgreSQL desechable en loopback. Configurá `DATABASE_URL`,
`STUDIO_IMPORT_DATABASE` con el nombre exacto de esa base y `STUDIO_MEDIA_ROOT`
con un directorio privado para la prueba. Instalá FFprobe o indicá su ruta con
`PHASE3_TEST_FFPROBE`.

```powershell
$fixture = Join-Path $env:TEMP 'delta-fase3-fixture'
python pruebas/fase2/crear_fixture.py $fixture
pnpm db:deploy
pnpm db:import-legacy --source "$fixture/manifest.json" --apply
pnpm check
pnpm test:phase3
```

La prueba arranca el build de Next en `127.0.0.1:3120` y controla el worker en
modo simulado. `PHASE3_TEST_ORIGIN` permite elegir otro puerto libre. Comprueba
cancelación, reconexión SSE, permisos, versiones, WAV y regrabación parcial. La
prueba de caída durante la síntesis comprueba el bloqueo por consumo incierto.
