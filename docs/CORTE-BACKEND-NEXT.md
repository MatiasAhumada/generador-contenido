# Ensayo de corte del backend Next.js

## Instalación de desarrollo

Ejecutá los comandos desde `delta-ai-studio/`. Instalá Node.js 22 y pnpm,
PostgreSQL 16, Chromium y FFmpeg. Para generar con
Codex, instalá su CLI y prepará un `CODEX_HOME` privado y distinto para cada
estudio. Web y worker ejecutan la misma revisión con `pnpm start` y
`pnpm start:worker`. El proceso de importación lee SQLite con Node.js. Python
solo es necesario para generar el fixture histórico de este ensayo.

Configurá `DATABASE_URL`, `STUDIO_ORIGIN`, `STUDIO_MEDIA_ROOT` y
`STUDIO_EXPORT_ROOT` antes de arrancar. El origen debe coincidir con la URL que
ve el cliente, incluido HTTPS en el VPS. Si Nginx sobrescribe `X-Real-IP` y la
aplicación solo acepta conexiones del proxy, configurá `STUDIO_TRUST_PROXY_IP=true`.
Nginx pasa SSE sin retener la salida del upstream. [Proxy y streaming en Next.js](https://nextjs.org/docs/app/guides/self-hosting#streaming-and-suspense).

Para habilitar `PUT /api/claves`, provisioná `STUDIO_SECRET_KEY` en ambos
procesos, con 32 bytes aleatorios codificados en Base64. Guardá la clave
maestra en el almacén del operador y conservá una copia junto con el plan de
recuperación, separada del respaldo de PostgreSQL. La API guarda Cartesia y
OpenRouter cifrados por estudio y devuelve sus estados. Un `null` desactiva
esa credencial, incluso si existía un valor de respaldo en el entorno. Para
Codex, usá la terminal del servicio con su `CODEX_HOME` asignado y ejecutá
`codex login`. `/api/claves/cli` consulta la sesión. El chequeo de sesión
comprueba las credenciales locales, mientras que el límite de uso se informa
al ejecutar una solicitud real. Los endpoints de diagnóstico de los otros
proveedores son consultas sin generación. [Clave actual de OpenRouter](https://openrouter.ai/docs/api/api-reference/api-keys/get-current-key).

## Preparar y verificar el destino

1. Registrá la revisión, el upstream anterior y su configuración. Ensayá con
   una copia de desarrollo autorizada. En la ventana del corte, pausá las
   mutaciones del origen mediante el proxy o el procedimiento del supervisor.
   Dejá que los trabajos terminen y guardá copias consistentes de SQLite y de
   los directorios de los estudios. Conservá el origen disponible para volver a
   enrutar antes de abrir escrituras.
2. En el destino de desarrollo, configurá `STUDIO_IMPORT_DATABASE` con el
   nombre de la base en loopback. Aplicá el esquema y validá el manifiesto.
   Revisá faltantes, colisiones y las firmas marcadas como obsoletas. Usá una
   copia independiente para corregir referencias ausentes.

   ```powershell
   pnpm install --frozen-lockfile
   pnpm db:deploy
   pnpm db:import-legacy --source "$fixture/manifest.json" --dry-run --check-target
   pnpm db:import-legacy --source "$fixture/manifest.json" --apply
   pnpm cutover:audit --require-drained
   pnpm check
   ```

3. Arrancá con `STUDIO_WRITE_MODE=verify`. Next permite lectura y la rotación
   de sesiones, y responde `503 CUTOVER_READ_ONLY` a las mutaciones del
   estudio. El worker sigue consumiendo la cola. Compará proyectos, firmas,
   versiones, recursos y costos históricos con el informe del importador.
   Verificá sesiones con cuentas de prueba y acceso cruzado denegado con `404`.
4. Apuntá el proxy de desarrollo a Next. Verificá `/api/health`, la entrada
   autenticada, `/api/salud` como operador, SSE, rangos y descargas. Ensayá
   volver al upstream anterior y retornar a Next mientras siga en `verify`.
5. Cuando terminen las comprobaciones, configurá `STUDIO_WRITE_MODE=live` y
   reiniciá web. Confirmá una mutación y la publicación de su trabajo en el
   destino. Conservá el reporte del ensayo junto con el respaldo y el momento
   de apertura.

## Procesos y proxy del VPS

Las unidades de `despliegue/next/` usan un usuario de servicio `delta-studio`,
la app en `/opt/delta-ai-studio/current/delta-ai-studio` y el archivo protegido
`/etc/delta-ai-studio/studio.env`. Creá esos recursos y montá las carpetas
privadas compartidas antes de activar las unidades. Instalá los `.service`
con permisos `0644` y asegurate de que `pnpm` esté en el `PATH` del servicio.
Validá con `systemd-analyze verify` y cargá las unidades con `systemctl daemon-reload`.
El fragmento `locations.conf` sustituye las ubicaciones del backend en el
vhost de desarrollo con TLS. Instalá `proxy.conf` en
`/etc/nginx/snippets/delta-studio-next-proxy.conf`, comprobá con `nginx -t`
y recargá Nginx. La máquina de desarrollo puede usar el mismo proxy con
puertos de prueba. [Directivas del proxy de Nginx](https://nginx.org/en/docs/http/ngx_http_proxy_module.html).

## Resolución de fallos y reversión

| Señal | Comprobación |
| --- | --- |
| `/api/health` devuelve `503` | Revisá la URL configurada, el acceso PostgreSQL y el resultado de `pnpm db:status`. |
| `/api/salud` indica `sin_latido` | Revisá `systemctl status delta-studio-worker` y sus mensajes. Web y worker deben compartir base y modo de proveedor. |
| La petición de escritura devuelve `CUTOVER_READ_ONLY` | Confirmá el estado del corte y `STUDIO_WRITE_MODE` del proceso web activo. |
| SSE entrega los eventos juntos | Revisá `proxy_buffering off`, la configuración efectiva de Nginx y el `Last-Event-ID` del cliente. |
| La voz o imágenes se detienen por consumo incierto | Conservá la versión anterior y conciliá el resultado del proveedor antes de reactivar el consumo. |
| El worker acusa un error de medios | Verificá que web y worker compartan raíces absolutas, permisos y credenciales R2 configuradas. |

Antes de habilitar escrituras en Next, revertí el upstream de Nginx al origen
anterior y mantené Next en `verify`. Después de habilitarlas, primero congelá
Next, drená los trabajos y respaldá PostgreSQL y los artefactos. Reconciliá
las escrituras nuevas, versiones y cargos antes de volver a admitir mutaciones
en el origen anterior. El reimportador preserva cambios locales y avisa si un
proyecto editado coincide con una modificación de la copia.

## Ensayo reproducible

Generá la copia con `python pruebas/fase2/crear_fixture.py <ruta>` y aplicá el
esquema en una base desechable. Importá de nuevo para comprobar la idempotencia.
Con el build terminado, configurá `PHASE5_TEST_NGINX` con la ruta absoluta al
ejecutable y ejecutá `pnpm test:phase5`. El ensayo arranca Next y el worker
como procesos Node separados, valida la configuración del proxy y cambia
Nginx de un origen de prueba a Next y de vuelta. Verifica `verify`, la apertura
de escrituras, la persistencia de charlas, credenciales cifradas, recetas,
estadísticas y recursos entre dos estudios.

El ensayo de desarrollo usa proveedores simulados. El cambio de upstream del
VPS y la comprobación con credenciales reales quedan pendientes. Las plantillas
de systemd se verificaron en WSL y el cambio de upstream se ensayó en Nginx local
con un origen anterior de prueba.

La paridad de producción de contenido ya incluye la creación y edición de
referencias de estilo, regeneración parcial, la biblioteca de moodboards
compartida, movimiento de cámara, transiciones avanzadas y los catálogos de
Jamendo y Freesound. `estadisticas.json` se importa al diario del estudio y
conserva los valores históricos de duración; los datos comparativos se calculan
con el volumen actual. Las llamadas reales a proveedores y el corte del VPS
siguen pendientes hasta que se confirmen las credenciales y la ventana de
operación.
