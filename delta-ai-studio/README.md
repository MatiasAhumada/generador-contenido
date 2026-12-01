# Delta AI Studio

Estudio privado de video en Next.js con PostgreSQL, Prisma y un worker
TypeScript. El portal está en `/login` y los proyectos en `/studio`.

## Desarrollo

Desde esta carpeta, usá Node.js 22 y pnpm 10.34.9. Conservá el `.env` si ya
tiene la conexión de PostgreSQL. Podés partir de `.env.example` y configurar
`DATABASE_URL`, `STUDIO_ORIGIN` y el directorio privado `STUDIO_MEDIA_ROOT`.

```powershell
pnpm install --frozen-lockfile
pnpm db:deploy
pnpm check
pnpm dev
```

El arranque local predeterminado usa `http://127.0.0.1:3000`. Para servir el
build, ejecutá `pnpm start` y `pnpm start:worker` en terminales separadas con
el mismo entorno.

## Prisma

La migración inicial se generó desde `prisma/schema.prisma` con
`pnpm exec prisma migrate dev --name initial_studio --create-only`. Para
generar una migración nueva en desarrollo, actualizá el esquema y usá
`pnpm db:migrate --name nombre_del_cambio`. Aplicá las migraciones versionadas
con `pnpm db:deploy` y regenerá el cliente con `pnpm db:generate`.

Para acceder, importá las cuentas autorizadas mediante la
[guía de acceso e importación](docs/PERSISTENCIA-E-IMPORTACION-NEXT.md).
Consultá la [guía del estudio](docs/ESTUDIO-NEXT.md) y la
[guía de despliegue](docs/CORTE-BACKEND-NEXT.md).
