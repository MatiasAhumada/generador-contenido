# Backend Next.js de Delta Labs Video Studio

`delta-ai-studio` vive en su propia carpeta dentro del repositorio. El arranque
sirve la ruta de salud y conecta PostgreSQL mediante Prisma. La fase 2 añade
acceso privado, persistencia por estudio e importación del legado.
La fase 3 añade generación de guion y voz a través de la API. La
[guía del worker y del pipeline](COLA-Y-PIPELINE-NEXT.md) describe el arranque,
las credenciales de desarrollo, los estados de trabajo y las pruebas.
La fase 4 incorpora generación de imágenes, composición y exportación de MP4.
La [guía del motor visual](MOTOR-VISUAL-NEXT.md) explica cómo probarlo.
La fase 5 incorpora el asistente, los diagnósticos y el procedimiento de corte.
Consultá la [guía de despliegue y reversión](CORTE-BACKEND-NEXT.md).
La fase 6 incorpora [el portal y el estudio de video en React](ESTUDIO-NEXT.md).

## Desarrollo local

Usá Node.js 22 LTS (22.12 o superior) y pnpm 10.34.9. Instalá y levantá
PostgreSQL 16 con estos comandos desde `delta-ai-studio/`. Conservá tu
`.env` si ya está configurado. El ejemplo usa PostgreSQL en Docker.

```powershell
pnpm install --frozen-lockfile
if (!(Test-Path .env)) { Copy-Item .env.example .env }
docker compose up -d --wait postgres
pnpm db:deploy
pnpm dev
```

Con PostgreSQL nativo, creá una base vacía para desarrollo y configurá
`DATABASE_URL` con su usuario, host y puerto. Para `db:migrate`, el usuario
necesita poder crear la base de sombra de Prisma. Prisma CLI lee `.env`
con dotenv y Next lo lee al arrancar. En una
instalación administrada, proporcioná la URL a ambos en el entorno del proceso.

En otra terminal, ejecutá `curl.exe -i http://127.0.0.1:3000/api/health`.
La respuesta es `200` con `{"ok":true,"service":"delta-ai-studio","database":"up"}`
si Prisma puede consultar PostgreSQL. Si falta la configuración o la base es
inaccesible, responde `503` y `DATABASE_UNAVAILABLE`. Las respuestas llevan
`Cache-Control: no-store` y no exponen la URL, el usuario ni el error del driver.
Si el portal anterior usa el puerto 3000, podés arrancar Next con
`pnpm dev --port 3100`.

## Comandos de verificación

| Comando | Qué comprueba o ejecuta |
| --- | --- |
| `pnpm db:generate` | Genera el cliente Prisma. Se ejecuta también al instalar y puede correr sin conexión a la base. |
| `pnpm db:migrate` | Aplica las migraciones en una base de desarrollo y permite crear nuevas migraciones. |
| `pnpm db:deploy` | Aplica las migraciones versionadas sin crear una base de sombra. |
| `pnpm db:status` | Comprueba qué migraciones están aplicadas. |
| `pnpm check` | Ejecuta lint, generador de tipos de Next, TypeScript y build. |
| `pnpm start` | Sirve el build de producción en loopback, listo para un proxy local. |
| `pnpm start:worker` | Consume la cola desde un proceso independiente del servidor HTTP. |

La instalación deja las tablas vacías. La
[guía de acceso e importación](PERSISTENCIA-E-IMPORTACION-NEXT.md) explica
cómo cargar cuentas y proyectos desde una copia de desarrollo.

## Resultado de las fases 0 y 1

- Se verificaron las 159 filas de la matriz contra los handlers vigentes. La
  prueba Python de manifiestos pasó sus nueve casos, incluidos el formato
  embebido y el fallo de escritura de una versión.
- Pasaron `pnpm install --frozen-lockfile`, la generación de Prisma y
  `pnpm check`. El build clasificó `/api/health` como ruta dinámica.
- En PostgreSQL 16 nativo y aislado, `db:migrate` y `db:deploy` aplicaron
  la migración en bases vacías independientes. Prisma descartó diferencias
  con el esquema. En un clon de la base migrada, `db:deploy` no encontró
  migraciones pendientes.
- Salud devolvió `200` en desarrollo. El build servido devolvió `200`, luego
  `503` tras detener PostgreSQL y volvió a `200` al arrancarlo. En ambos
  estados se comprobó `Cache-Control: no-store`.
- Next avisó de latencia del sistema de archivos en `.next/dev` sobre
  la unidad local `E:`. La petición en desarrollo pasó. La configuración
  de Compose queda disponible para desarrollo con Docker.

## Dónde seguir

La [matriz de contratos](MATRIZ-CONTRATOS-BACKEND.md) enlaza cada operación con
su handler vigente, consumidores, controles de acceso y casos de paridad.
La [propuesta de migración](PROPUESTA-MIGRACION-BACKEND-NEXT.md) define las
fases de la migración. Los comandos de la aplicación se ejecutan desde
`delta-ai-studio/`.
