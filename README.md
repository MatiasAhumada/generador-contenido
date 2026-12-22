# Delta Studio

Estudio privado de video en Next.js con PostgreSQL, Prisma y un worker
TypeScript. El acceso está en `/login` y la pantalla principal en `/shorts`.
El estudio crea videos verticales para YouTube Shorts y TikTok desde una idea,
con [idea asistida y guion verificable](docs/COD-1755.md) para narraciones de
35 a 45 segundos. La biblioteca anterior sigue en `/studio`.

## Verificar una instalación después de mover el repositorio

Usá Node 22.12+ de la rama 22 y pnpm 10.34.9 en una copia limpia.
No copies `node_modules` ni el cliente generado de Prisma. Los enlaces de
pnpm pueden conservar rutas absolutas de la ubicación anterior.

1. Ejecutá `pnpm install --frozen-lockfile` desde la raíz. El postinstall genera Prisma.
2. Verificá en privado el host y la base de desarrollo de `DATABASE_URL`,
   las rutas absolutas existentes de `STUDIO_MEDIA_ROOT`, `STUDIO_EXPORT_ROOT`
   y la ubicación de la clave de proveedores. Web y worker deben compartirlas.
   Conservá la clave original. Si usás Compose, comprobá el nombre del proyecto
   y el volumen asociado a `postgres-data` antes de levantar PostgreSQL.
3. Ejecutá `pnpm db:status`, `pnpm test:costs`, `pnpm test:shorts`,
   `pnpm test:shorts:errors` y `pnpm check`.
4. Para ensayar sin tocar la biblioteca, elegí un `QA_DATABASE_NAME` nuevo
   con prefijo `delta_frontend_qa_` en ambas terminales. Ejecutá `pnpm qa:prepare`
   y luego `pnpm qa:start`. Con la cuenta Alice del fixture de fase 2,
   abrí `/proyecto/demo` y comprobá que se conservan sus versiones al reabrirlo.

## Crear tu usuario y comenzar a usar el estudio

Desde `delta-ai-studio/`, con PostgreSQL y `DATABASE_URL` ya configurados
en `.env`, ejecutá:

```powershell
pnpm db:deploy
pnpm seed
pnpm dev
```

Entrá en <http://127.0.0.1:3000/login> con usuario **`admin`** y contraseña
**`admin123`**. El seed incluye esas credenciales de desarrollo: no requiere
variables `SEED_*`. Crea una cuenta administradora activa y su estudio vacío,
usando el hash de contraseña del sistema.

También podés ejecutar `pnpm seed` por separado sobre una base ya migrada:
si la cuenta existe, conserva su contraseña, permisos, bloqueo, estado y
estudio. Después de `pnpm reset`, el acceso vuelve a ser `admin` / `admin123`.
El seed no imprime la contraseña ni su hash.

Para este usuario arrancá con `pnpm dev`: los comandos `qa:*` usan otra
base y sus propias cuentas sintéticas. `STUDIO_PROVIDER_MODE=fixture`
mantiene la IA simulada para web y worker, con datos y login reales.

La pantalla inicial tiene una barra superior de tema y cierre de sesión,
el recuadro de la idea y la colección de videos debajo. Los botones de
Codex y OpenRouter abren modales; no hay formularios de conexión
ocupando la landing. La idea y sus selectores se habilitan al completar
las dos conexiones. OpenRouter usa una única API key para imagen, voz y video.
No se configuran tarifas ni presupuestos.

Para usar proveedores reales, configurá `STUDIO_PROVIDER_MODE=live`.
Desde los botones guardá la clave de OpenRouter y presioná
**Iniciar sesión en Codex**. Se abre el acceso oficial de ChatGPT en otra
ventana; al completarlo, el estudio detecta la sesión y cierra esa ventana.
Si el navegador bloquea la apertura, el modal ofrece **Continuar en ChatGPT**.
No necesitás ejecutar un comando para iniciar sesión en Codex.

Debajo de la idea podés elegir el modelo y su esfuerzo de razonamiento.
El catálogo real se consulta a Codex con tu cuenta; la selección se guarda
en el proyecto y se usa para su investigación y dirección creativa.
Si falta configurar algo, la pantalla lo indica y bloquea escritura y generación.
El modo fixture usa conexiones de prueba explícitas y se identifica como simulado;
también exige completar su configuración antes de habilitar la idea.

Al terminar un video se muestra un único **Costo final aproximado**, sin
desglose por etapas ni límites que bloqueen la producción. Se calcula con
los consumos registrados y referencias automáticas; no es una factura.
Las bases del cálculo y su QA están en [Costo final sin configuración](docs/COSTO-FINAL-SIN-CONFIGURACION.md).

Si falla un short, el modal muestra la etapa y permite revisar el guion.
**Reintentar carga** vuelve a consultar el detalle sin generar de nuevo.
El diagnóstico privado y el recorrido para probar solo el guion están en
[Diagnóstico de errores de Shorts](docs/DIAGNOSTICO-ERRORES-SHORTS.md).
La corrección para continuar usando el guion vigente y el esquema estricto
de cámaras está en [Reutilizar guion validado](docs/REUTILIZAR-GUION-VALIDADO.md).

La sesión se guarda
en un directorio privado del estudio; no se copia la sesión de este chat.
Después verificá los proveedores en Ajustes y reiniciá web y worker si
cambiaste variables de entorno. OpenRouter tiene sus propios
costos; Codex conserva los límites y modelos de tu plan.

El servidor necesita Codex instalado. Para cifrar las claves usa
`STUDIO_SECRET_KEY`, si está definida, o crea una clave maestra persistente en
`.local/secrets/providers.key`. Conservá ese archivo: cambiarlo impide abrir
credenciales ya guardadas. Web y worker deben compartir el mismo almacén.
`STUDIO_SECRET_FILE` permite elegir otra ruta privada absoluta.
El comando `pnpm codex:login` se conserva como alternativa de mantenimiento.

El flujo, los costos orientativos y la evidencia de QA están en
[el rediseño para Shorts/TikTok](docs/REDISENO-SHORTS-TIKTOK.md).
La UI actual, la persistencia y el QA sobre el puerto 3000 están documentados en
[Landing y conexiones por modal](docs/REDISENO-LANDING-Y-MODALES.md).
La entrega anterior de acceso y selectores se conserva en
[Inicio único y conexiones](docs/INICIO-UNICO-Y-CONEXIONES.md).

## Resetear la base y volver a crear el usuario

```powershell
pnpm reset
```

**Borra los datos de la base/esquema que apunta `DATABASE_URL`, sin pedir
confirmación.** Ejecuta `prisma migrate reset --force`, reaplica todas las
migraciones y corre el mismo seed configurado para `pnpm seed`. Si Prisma
falla, no ejecuta el seed. Detené web y worker antes de usarlo sobre su base.
Los archivos de medios en disco no se eliminan.

Se usa el mismo `DATABASE_URL` para reset y seed.
Prisma 7 requiere invocar el seed explícitamente después del reset;
[comportamiento documentado](https://www.prisma.io/docs/orm/v7/prisma-migrate/workflows/seeding).

Para verificar este flujo: `pnpm test:seed`. Crea una base PostgreSQL local
temporal, prueba alta, repetición, validaciones y reset con seed, y elimina
solo esa base al terminar. Requiere un usuario PostgreSQL con permiso para
crear bases; no resetea la base configurada en tu `.env`.

## Probar el frontend con IA simulada

Requisitos: Node.js 22.12 o posterior de la rama 22, pnpm 10.34.9,
PostgreSQL local, Python 3.12 y FFmpeg/ffprobe disponibles en `PATH`.
La suite complementaria necesita Google Chrome instalado.

Conservá el `.env` existente. En una instalación nueva, copiá
`.env.example` a `.env` y completá `DATABASE_URL` con una conexión PostgreSQL
local cuyo usuario pueda crear la base de QA. Desde esta carpeta:

```powershell
pnpm install --frozen-lockfile
pnpm qa:prepare:all
pnpm qa:dev
```

Abrí <http://127.0.0.1:3136/login>. Para revisar estilos y crear videos:
usuario `qa-style`, contraseña sintética `clave sintética estilos Nº4!`.
Para una cuenta sin proyectos ni estilos: `qa-empty`, contraseña
`clave sintética vacío Nº0!`.

`qa:prepare:all` aplica las migraciones, importa los fixtures existentes y
prepara biblioteca, estilos, moodboard y estados de entrega. Arranca un
worker simulado temporal para completar esos datos y lo cierra al terminar.
El comando conserva los datos y las contraseñas existentes; no reinicia la
base. `qa:dev` inicia juntos la web y el worker de trabajo.

QA exige PostgreSQL en loopback y usa por defecto `delta_frontend_qa`, con
medios en `.local/frontend-qa/delta_frontend_qa/`. Configura los proveedores
simulados y almacenamiento local para sus procesos; conserva `.env`.
La autenticación, CSRF y persistencia son reales.

## Entrega final de frontend

El cierre se ensaya en una base nueva, `delta_frontend_qa_fase6`, y el puerto
3137. Para reproducir ese mismo perfil, definí estas variables en cada
terminal que use los comandos de QA:

```powershell
$env:QA_DATABASE_NAME = 'delta_frontend_qa_fase6'
$env:QA_PORT = '3137'
pnpm qa:prepare:all
pnpm check
pnpm qa:start
```

Abrí <http://127.0.0.1:3137/login>. En otra terminal con las mismas variables:

```powershell
pnpm qa:browser
pnpm test:frontend:phase4
```

`qa:start` sirve el build y levanta el worker. Detené la instancia del mismo
puerto antes de arrancar otra o reconstruir el build que está usando.
Los comandos por fase `qa:prepare`, `qa:prepare:phase2`, `qa:prepare:phase4`
y `qa:prepare:phase5` siguen disponibles para preparar conjuntos separados.
Los dos últimos requieren un worker de QA activo.

El recorrido integrado, las cuentas, las capturas claro/oscuro, los resultados
y los límites de la revisión están en la
[entrega de frontend, fase 6](docs/FRONTEND-FASE-6.md).

## Desarrollo

El arranque general usa `http://127.0.0.1:3000`. Conservá la conexión de
PostgreSQL en `.env` y configurá `STUDIO_ORIGIN` y una ruta absoluta para
`STUDIO_MEDIA_ROOT`, según `.env.example`.

```powershell
pnpm db:deploy
pnpm check
pnpm dev
```

Para servir ese build, ejecutá `pnpm start` y `pnpm start:worker` en
terminales separadas con el mismo entorno.

## Presupuesto de producción

Aplicá la migración con `pnpm db:deploy` y ejecutá `pnpm db:generate` antes de
iniciar la web y el worker. Ambos deben usar las mismas variables.

- `STUDIO_DAILY_LIMIT_USD` define el tope por estudio y día UTC. Por defecto
  es USD 1,50. Las reservas pendientes siguen ocupando saldo al cambiar de día.
- `STUDIO_OPENROUTER_FEE_BPS` indica la comisión adicional en puntos básicos.
  El valor predeterminado es 0. Usá 500 para un 5 % solo si la tarifa del
  proveedor todavía no lo incluye. Cada reserva conserva su propia comisión.
- El tope acumulado por video sigue la política del proyecto. Un presupuesto
  positivo menor lo reduce. Los ceros históricos no anulan esa política.
- Para voz real, registrá en `PUT /api/coste/tarifas` los campos
  `tts.proveedor` (openrouter), `tts.modelo` y `tts.usd_por_caracter`.
  Usá el precio verificado del modelo elegido. Sin precio por carácter
  se bloquea la síntesis. Codex usa la cuota de su plan por separado.

En `GET /api/proyectos/{id}/coste`, `presupuesto` distingue el estimado
original, las reservas y el importe confirmado con comisión. Sin un importe
del proveedor, una entrega exitosa conserva su estimación en el comprometido.
Una solicitud sin respuesta conserva la reserva hasta conciliarla. Ingresá
el cargo del proveedor sin comisión adicional al resolver el incidente.
Para consultar el gasto de un lote, repetí `proyecto` en
`GET /api/coste/global?proyecto=uno&proyecto=dos`. Los totales de simulación
se mantienen separados de los reales. El límite de filas no recorta la suma.

## Entregas anteriores

- [Fase 0: línea base, requisitos y cuentas](docs/FRONTEND-FASE-0.md).
- [Fase 1: identidad, login y selector de tema](docs/FRONTEND-FASE-1.md).
- [Fase 2: navegación, biblioteca y recuperación](docs/FRONTEND-FASE-2.md).
- [Fase 3: editor de las cinco secciones](docs/FRONTEND-FASE-3.md).
- [Fase 4: estilos, configuración y asistente](docs/FRONTEND-FASE-4.md).
- [Fase 5: trabajos y entrega temporal del MP4](docs/FRONTEND-FASE-5.md).

## Prisma

La migración inicial se generó desde `prisma/schema.prisma` con
`pnpm exec prisma migrate dev --name initial_studio --create-only`. Para
una migración nueva, actualizá el esquema y usá
`pnpm db:migrate --name nombre_del_cambio`. Aplicá las migraciones
versionadas con `pnpm db:deploy` y regenerá el cliente con `pnpm db:generate`.

Para acceder, consultá la [guía de acceso e importación](docs/PERSISTENCIA-E-IMPORTACION-NEXT.md),
la [guía del estudio](docs/ESTUDIO-NEXT.md) y la
[guía de despliegue](docs/CORTE-BACKEND-NEXT.md).
