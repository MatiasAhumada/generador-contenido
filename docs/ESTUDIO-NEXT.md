# Delta Labs Video Studio en Next.js

El portal abre en `/login` y la biblioteca privada en `/studio`. Ejecutá los
comandos desde `delta-ai-studio/`. Instalá el
proyecto y prepará PostgreSQL según la [guía de desarrollo](BACKEND-NEXT.md).
Las cuentas se cargan mediante el [importador de acceso y proyectos](PERSISTENCIA-E-IMPORTACION-NEXT.md).
Con `pnpm dev` arrancan la web y el worker. Si usás otro puerto, ajustá
`STUDIO_ORIGIN` al origen que vas a abrir en el navegador.

1. Creá un proyecto desde la biblioteca o elegí un estilo de canal guardado.
2. Cargá el material de origen y completá el brief. En Guion podés elegir el
   modelo de Codex y revisar o pedir la reescritura de un bloque. En Voz podés
   consultar el catálogo, guardar la selección y generar una muestra.
3. En Imágenes, subí y elegí referencias. En Montaje podés ajustar subtítulos,
   transiciones y música. Guardá las modificaciones de cada sección antes de
   cambiar de pestaña o iniciar una generación.
4. Elegí **Generar video** o **Generar etapa**. El diálogo muestra los pasos
   previstos, el tiempo y la estimación disponible. En Trabajos podés ver el
   progreso, solicitar la cancelación y consultar el estado final.
5. Cuando el montaje termine, abrí Montaje para previsualizar y descargar el
   MP4. Si venció, solicitá un nuevo montaje.

Ajustes reúne la apariencia y las credenciales de generación. El asistente
permite consultas sobre el estudio o un proyecto seleccionado. La configuración
operativa de Codex, tarifas, almacenamiento y servicios está en la
[guía de corte](CORTE-BACKEND-NEXT.md).

## Prueba de navegador

Usá una base de desarrollo descartable con las cuentas del
[fixture de la fase 2](PERSISTENCIA-E-IMPORTACION-NEXT.md#ensayo-reproducible),
Chromium y FFmpeg. Configurá una carpeta privada de medios, aplicá las
migraciones, importá el fixture e iniciá ambos procesos con proveedores
simulados. Configurá el origen y el modo desde la terminal que arranca la
aplicación.

```powershell
$env:STUDIO_ORIGIN = 'http://127.0.0.1:3136'
$env:STUDIO_PROVIDER_MODE = 'fixture'
$env:STUDIO_FIXTURE_DELAY_MS = '750'
pnpm dev --port 3136
```

En otra terminal, ejecutá la prueba y las verificaciones.

```powershell
$env:STUDIO_BROWSER_TEST_ORIGIN = 'http://127.0.0.1:3136'
pnpm test:phase6
pnpm check
```

La prueba usa Chrome, inicia sesión y recorre teléfono, tablet y escritorio.
Comprueba los temas, la carga de una referencia, la cancelación, los eventos
de progreso, la entrega del MP4 autenticado por rango, el asistente simulado
y la recuperación de un proyecto de la papelera.
