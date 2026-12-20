# Acceso privado y migración de datos

La fase 2 persiste proyectos, papelera, pasos, versiones, unidades, ajustes,
presets, recetas y registros históricos en PostgreSQL. Los IDs públicos de
proyecto pertenecen al estudio de la sesión. El mismo ID puede existir en
dos estudios. Las rutas con IDs de proyecto, preset o archivo aplican ese
alcance antes de consultar o modificar datos.

## Configuración

Aplicá `pnpm db:migrate` en tu base de desarrollo. Configurá estas variables
en el entorno compartido por Next y el importador cuando corresponda.

| Variable | Uso |
| --- | --- |
| `DATABASE_URL` | PostgreSQL. |
| `STUDIO_ORIGIN` | Origen público exacto. En producción es obligatorio. Usá HTTPS para un host que no sea loopback. |
| `STUDIO_MEDIA_ROOT` | Directorio absoluto y privado para los recursos importados. Reservá otro directorio para la copia del legado. |
| `STUDIO_IMPORT_DATABASE` | Nombre exacto de la base local autorizada para aplicar una importación o consultar colisiones. |
| `STUDIO_TRUST_PROXY_IP` | `true` si el proxy confiable reemplaza `X-Real-IP` en cada petición. Con el valor por defecto se usa un límite compartido. |

Pedí `GET /api/csrf`, enviá su cookie y el token en `X-CSRF-Token` al hacer
`POST /api/login`. Acepta JSON o formulario y mantiene el acceso legado
por contraseña. El cliente también puede indicar `username`. La respuesta de
login rota la cookie. Pedí `GET /api/csrf` otra vez con esa cookie antes de
mutar datos. `GET /api/me` devuelve la cuenta. `POST /api/logout` revoca la
sesión. El alias `GET /api/_auth` conserva el uso del proxy durante una
transición. El portal visual se incorpora en la fase de frontend.

El identificador de sesión se guarda como hash, caduca a las 12 horas y la
cookie se sirve como `HttpOnly` y `SameSite=Lax` con `Secure` bajo HTTPS.
El límite de intentos, el bloqueo y los eventos de login se persisten en
PostgreSQL. Las cuentas inactivas pierden acceso a sus sesiones.

## Primera cuenta de operación

El seed incluye el usuario de desarrollo `admin` con contraseña `admin123`
y nombre visible `Operador Delta Labs`. No requiere variables `SEED_*`.

```powershell
pnpm db:deploy
pnpm seed
```

El seed crea la cuenta con rol `admin` y su estudio. Si el usuario ya existe,
conserva su contraseña, permisos y estudio. Puede ejecutarse en una base
con otras cuentas sin modificarlas. `pnpm reset` ejecuta Prisma con `--force`,
borra la base/esquema de `DATABASE_URL` sin confirmación, reaplica las migraciones
y ejecuta ese mismo seed. El usuario queda listo con `admin` / `admin123`.
Detené web y worker antes del reset. Consultá
[acceso y reset](../README.md#crear-tu-usuario-y-comenzar-a-usar-el-estudio).

El alta interactiva original continúa disponible:

En una base vacía, creá el primer operador después de aplicar las migraciones:

```powershell
pnpm db:deploy
pnpm operator:create
```

El comando solicita el usuario y nombre visible, y lee la contraseña sin
mostrarla ni aceptarla como argumento. Crea la cuenta con rol de operación y su
estudio dentro de una transacción. Si la base ya contiene usuarios o estudios,
el comando se detiene sin modificarlos. Para bases que conservan cuentas del
legado, usá el importador en vez de crear una segunda cuenta inicial.

## Inventario de una copia

Prepará una copia autorizada de la base de acceso y un directorio por cuenta.
Usá el archivo `app.db` obtenido de una copia de seguridad coherente de SQLite.
Si la copia tiene operaciones pendientes en `app.db-wal`, prepará una nueva
copia con la API de backup de SQLite o después de aplicar el WAL. Next importa
las cuentas y los hashes scrypt. Los usuarios vuelven a iniciar sesión.

El manifiesto identifica qué directorio corresponde a cada cuenta. Las rutas
relativas parten de la carpeta del manifiesto. El offset se aplica a las fechas
de los proyectos que carecen de zona. Usá uno que corresponda a la copia.

```json
{
  "origen": "ensayo-estudio",
  "acceso": "acceso/app.db",
  "offsetLocal": "-03:00",
  "estudios": [
    {
      "usuario": "operador",
      "proyectos": "operador/proyectos",
      "ajustes": "operador/ajustes.json",
      "presets": "operador/presets.json",
      "bancoPresets": "operador/banco/presets",
      "recetas": "operador/recetas.json",
      "historial": ["operador/bitacora_global.jsonl", "operador/coste_global.jsonl"],
      "estadisticas": "estadisticas.json"
    }
  ]
}
```

Salvo `usuario` y `proyectos`, los campos de cada estudio son opcionales.
`proyectos/_papelera` se descubre dentro del árbol. Los secretos de los
proveedores se administran por separado. El informe omite hashes, credenciales
y rutas absolutas.

```powershell
pnpm db:import-legacy --source <manifiesto> --dry-run
pnpm db:import-legacy --source <manifiesto> --dry-run --check-target
pnpm db:import-legacy --source <manifiesto> --apply
```

El primer comando es de solo lectura y funciona sin PostgreSQL. El segundo
compara IDs y revisiones con una base de desarrollo local. `--apply` repite
esa comprobación, copia los archivos locales por SHA-256 y publica referencias,
versiones y punteros activos en una transacción. Repetir una importación
sin cambios reutiliza los registros. Un cambio del origen en un proyecto que
también se editó en Next requiere revisión. Los borrados del origen requieren
reconciliación expresa.

Los manifiestos embebidos y externos conservan sus firmas y salidas. Los
valores usados en las firmas se dejan en su forma de origen. Las respuestas
traducen las rutas a enlaces privados de los archivos registrados. Un
manifiesto truncado o una versión activa ausente bloquea la aplicación.
Los archivos faltantes y las referencias equivocadas se informan en el
inventario. Las imágenes históricas y sus mapas `_r2.json` se omiten; las
escenas activas que dependían de una imagen quedan invalidadas y el informe
indica cuáles deben regenerarse. La configuración nueva de R2 empieza vacía.
Las estadísticas históricas de `estadisticas.json` se guardan en el historial
del estudio y se incluyen en las comparativas; las valoraciones futuras quedan
vinculadas a trabajos nuevos. Si el archivo era global, decláralo en un solo
estudio para evitar duplicar muestras. Los demás archivos de audio, guion y
proyecto siguen sujetos a las reglas de importación existentes.

## Ensayo reproducible

Ejecutá los siguientes pasos sobre una base PostgreSQL vacía de prueba. El
fixture Python genera datos con las firmas del backend anterior y simula
dos cuentas con el mismo ID de proyecto. Python se requiere solo para
generar esta referencia.

```powershell
$fixture = Join-Path $env:TEMP 'delta-fase2-fixture'
python pruebas/fase2/crear_fixture.py $fixture
pnpm db:deploy
pnpm db:import-legacy --source "$fixture/manifest.json" --dry-run
pnpm db:import-legacy --source "$fixture/manifest.json" --apply
pnpm db:import-legacy --source "$fixture/manifest.json" --apply
pnpm dev
```

Con Next en ejecución, usá otra terminal para el caso HTTP. Crea y modifica
datos de prueba y al final comprueba el bloqueo de acceso. Arrancá cada ensayo
desde una base descartable recién migrada.

```powershell
$fixture = Join-Path $env:TEMP 'delta-fase2-fixture'
$env:PHASE2_TEST_BASE_URL = 'http://127.0.0.1:3000'
$env:PHASE2_TEST_EXPECTED = Join-Path $fixture 'expected.json'
pnpm test:phase2
```

Node.js 22 puede mostrar un aviso de API experimental al ejecutar el
importador porque utiliza `node:sqlite`. La ejecución de Next usa PostgreSQL.

## Resultado de la validación

- PostgreSQL 16 aplicó la migración tanto sobre la base de fase 1 como sobre
  una base vacía. Prisma no detectó diferencias entre la base y el esquema.
- El ensayo importó 2 estudios, 4 proyectos, 12 versiones y 19 recursos.
  Repetir la importación dejó los 4 proyectos como estaban. Una copia con
  el manifiesto activo truncado se rechazó y preservó el destino.
- Pasaron `pnpm check` y el ensayo HTTP contra `next start`. Se compararon
  los estados y las firmas de Python para los ocho pasos de dos proyectos.
  También se comprobaron recursos propios y ajenos, rangos, CSRF, bloqueo,
  revocación, duplicación de estilos con su taller, reversión y papelera.
