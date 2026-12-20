# Piloto de Delta AI Studio en VPS

## Requisitos del proceso

- Node.js 22.12 o posterior de la serie 22, pnpm 10.34.9 y PostgreSQL 16.
- FFmpeg con `libx264`, AAC y `libass`, más Chromium o Chrome.
- Cuenta del sistema `delta-studio`; el servicio web y el worker comparten
  directorio de trabajo, archivo de entorno y acceso a las mismas raíces.

La unidad de systemd espera un checkout en
`/opt/delta-ai-studio/current/delta-ai-studio`. Los archivos de unidades y
proxy están en esta carpeta. El deploy instala las dependencias de runtime,
incluyendo Prisma CLI y `tsx`, porque las migraciones y el worker los usan.

## Preparar una versión

Desde `delta-ai-studio/`:

```sh
pnpm install --frozen-lockfile
pnpm db:deploy
pnpm build
```

El `postinstall` genera el cliente Prisma desde `prisma/schema.prisma` y la
construcción empaqueta la app y sirve `public/` desde esta misma carpeta. El
worker ejecuta `src/server/worker/main.ts` con `tsx`; no hace falta copiar una
segunda app ni el directorio legado.

## Variables fuera de Git

Guardar `/etc/delta-ai-studio/studio.env` con permisos `0600`, propiedad de
`root:delta-studio`, y enlazarlo desde ambos servicios. Configurar como mínimo:

```dotenv
DATABASE_URL=
STUDIO_ORIGIN=https://studio.example.com
STUDIO_MEDIA_ROOT=/var/lib/delta-ai-studio/media
STUDIO_EXPORT_ROOT=/var/cache/delta-ai-studio/exports
STUDIO_PROVIDER_MODE=live
STUDIO_SECRET_KEY=
R2_ENDPOINT=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
R2_BUCKET_NAME=
R2_PUBLIC_URL=
```

Usar exactamente esos cinco nombres R2. `R2_PUBLIC_URL` puede quedar vacía;
las imágenes se sirven con autorización de la app. Crear el bucket nuevo
vacío. `STUDIO_SECRET_KEY` debe ser una clave Base64 de 32 bytes para cifrar en
PostgreSQL las credenciales ingresadas en la aplicación. `STUDIO_PROVIDER_ACCOUNTS`
es un fallback JSON opcional por estudio; no copiar valores de credenciales a Git
o a archivos de fixtures. Definir rutas absolutas privadas para los directorios de
medios y exportación, legibles y escribibles por `delta-studio`.

Aplicar migraciones y crear el primer operador desde la versión desplegada:

```sh
pnpm db:deploy
pnpm operator:create
```

El comando del operador solicita la contraseña de forma interactiva. No pasarla
como argumento.

## Arranque y comprobación

Instalar las unidades de `delta-studio-web.service` y
`delta-studio-worker.service`, incluir `locations.conf` y `proxy.conf` en el
server HTTPS de Nginx, y luego ejecutar:

```sh
systemctl daemon-reload
systemctl enable --now delta-studio-web delta-studio-worker
systemctl status delta-studio-web delta-studio-worker
```

Comprobar `/api/salud` por HTTPS, crear o iniciar sesión en el estudio y
confirmar que la salud informa ambos procesos. Ejecutar primero un trabajo con
fixtures en el VPS de ensayo. Las llamadas reales a Cartesia, OpenRouter y R2
se hacen después de confirmar sus credenciales. La salud del operador informa
el espacio de intermedios, exportaciones temporales y archivos de recuperación.
