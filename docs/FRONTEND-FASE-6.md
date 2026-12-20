# Frontend · Fase 6

Entrega local del 1 de diciembre de 2026. Alcance: regresión, correcciones de
las fases anteriores y procedimiento de revisión sobre la app Next existente.
La identidad y el logo siguen el sistema de diseño aplicado en las fases previas.
Login, sesiones, CSRF y persistencia PostgreSQL son reales; la IA usa fixtures.

## Abrir y reproducir

- Login: <http://127.0.0.1:3137/login>.
- Resultado de escritorio: <http://127.0.0.1:3137/proyecto/la_biblioteca_de_las_cosas_fase_6_escritorio?tab=montaje>.
- Resultado móvil: <http://127.0.0.1:3137/proyecto/la_biblioteca_de_las_cosas_fase_6_movil?tab=montaje>.
- Usuario recomendado: `qa-style`; contraseña sintética: `clave sintética estilos Nº4!`.
- Cuenta vacía: `qa-empty`; contraseña sintética: `clave sintética vacío Nº0!`.

Los enlaces al montaje requieren la cuenta `qa-style`. Al abrirlos sin sesión,
el login conserva el destino y la pestaña. La descarga tiene vencimiento:
si ya venció, usá **Generar montaje** para obtener otra exportación.

Otros datos disponibles para explorar estados:

| Usuario | Contraseña sintética | Datos |
| --- | --- | --- |
| `qa-library` | `clave sintética biblioteca Nº2!` | 18 proyectos con nombres largos para búsqueda, orden y layout. |
| `qa-delivery` | `clave sintética entregas Nº5!` | Proyectos sin exportación, vencidos y trabajos fallidos o por revisar; también conserva las ejecuciones de regresión. |
| `Alice` | `clave sintética Nº1!` | Cuenta de la suite de recorrido general y proyecto histórico Demo. |

Requisitos y arranque completos en [README](../README.md). Desde
`delta-ai-studio/`, con Node 22, pnpm 10.34.9, PostgreSQL local, Python 3.12
y FFmpeg/ffprobe en PATH:

```powershell
$env:QA_DATABASE_NAME = 'delta_frontend_qa_fase6'
$env:QA_PORT = '3137'
pnpm install --frozen-lockfile
pnpm qa:prepare:all
pnpm check
pnpm qa:start
```

En una instalación nueva, primero copiá `.env.example` a `.env` y completá
`DATABASE_URL` con una conexión local cuyo usuario pueda crear la base de QA.
En el workspace existente, conservá `.env`. Detené la instancia del mismo
puerto antes de reconstruir el build que está usando.

`qa:prepare:all` agrupa los preparadores existentes. Aplica las migraciones,
importa datos y prepara biblioteca, estilos y entregas. Crea un worker temporal
simulado, espera los fixtures y cierra ese proceso al terminar. Se ejecutó en
una base nueva y se repitió sin reiniciar la base ni reemplazar contraseñas.
Los medios quedan en `.local/frontend-qa/delta_frontend_qa_fase6/`.
El perfil anterior `delta_frontend_qa` se conserva.

## Procedimiento corto en el navegador integrado

1. Abrí el login, usá Tab y Espacio sobre **Modo oscuro**, e ingresá con `qa-style`.
2. En **Nuevo proyecto**, cargá un nombre, texto de referencia, 10 segundos y
   formato vertical u horizontal. Crealo, completá el título del material y
   las indicaciones; usá **Guardar material** y **Guardar brief**. Recargá.
3. Abrí **Estilos**, entrá a **Documental de barrio** y revisá las tres imágenes,
   el banco aprobado y la propuesta del moodboard. En **Ajustes**, usá
   **Comprobar proveedores** y revisá la indicación de simulación.
4. Volvé al proyecto, elegí **Generar video**, revisá la estimación e iniciá.
   Abrí **Ver trabajo**, recargá y esperá **Trabajo listo**. Abrí el resultado,
   reproducí el video y descargá el MP4.
5. Copiá la URL del montaje, cerrá sesión y abrí ese enlace. Comprobá que
   requiera login y que después de entrar vuelva a **Montaje**.
6. Repetí en móvil y escritorio. En tablet, revisá el menú, estilos y montaje.
   Cambiá el tema en cada tamaño. Revisá el foco y que no haya scroll horizontal.

## Correcciones de esta fase

- El editor usaba una columna implícita de CSS Grid. Un nombre de 118 caracteres
  sin separaciones expandía esa columna hasta 1985 px y el documento hasta
  2005 px en una pantalla de 320 px. Se definió una columna que puede reducirse
  al contenedor. La reproducción posterior midió 305 px de documento y 320 px
  de viewport, con 15 px ocupados por la barra vertical del navegador.
- Progress y Slider usan el color semántico `accent-foreground` para el
  indicador y el borde del control. El indicador anterior en oscuro tenía
  2,66:1 frente a su pista; ahora tiene 8,29:1. En claro tiene 8,44:1.
- La hora de vencimiento provocaba un error de hidratación: Node renderizaba
  `p.\u00a0m.` y Chromium `p. m.`. Se normalizaron los espacios no separables
  del formato horario compartido, manteniendo la zona de Buenos Aires.
  La recarga posterior en desarrollo dejó cero errores o avisos nuevos.
- La preparación completa funciona con un solo comando y Python usa UTF-8
  para mantener legibles los mensajes de los fixtures en Windows.

Los colores proceden de los estilos renderizados. El umbral de referencia para
gráficos y controles significativos es 3:1 según
[WCAG 2.2, contraste no textual](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html).
Las mediciones son un muestreo de la interfaz, no una certificación completa.

| Muestra | Claro | Oscuro |
| --- | ---: | ---: |
| Texto principal / fondo | 16,38:1 | 15,73:1 |
| Texto secundario / panel | 8,48:1 | 7,24:1 |
| Texto de botón primario / botón | 5,99:1 | 5,31:1 |
| Indicador / pista | 8,44:1 | 8,29:1 |
| Foco / tarjeta | 6,44:1 | 9,31:1 |

## Recorrido verificado

El navegador integrado fue la comprobación principal. Se creó y guardó un
proyecto distinto en móvil (390×844) y en escritorio (1440×1000), sobre la base
recién preparada. Se revisaron también 320×740 y tablet de 768×1024.

| Pantalla o estado | Resultado observado |
| --- | --- |
| Login y Switch | Cambio con teclado, foco visible y tema conservado al recargar, entrar y salir. |
| Creación | Nombre vacío muestra error y lleva el foco al campo; creación válida persiste. |
| Material y brief | Título, texto, instrucciones, 10 s y formato permanecen después de recargar. |
| Menú móvil | Escape cierra el panel y devuelve el foco al botón que lo abrió. |
| Estilos | Catálogo, nombre largo, detalle, tres referencias y moodboard con banco/propuesta. |
| Ajustes | Apariencia sincronizada; Codex disponible simulado, otros cuatro sin configurar y comprobación simulada. |
| Trabajo | Cola, ejecución, avance por etapas, recarga y estado final Listo. |
| Montaje | Vista previa reproducible, descarga y controles de composición. |
| Slider de música | Flechas modifican 15 % → 16 % → 15 %; foco y borde visibles en ambos temas. |
| Enlace directo | Sin sesión redirige al login con `next`; al ingresar vuelve al mismo montaje. |
| Layout | Mediciones sin desbordamiento horizontal en los tamaños observados, incluido el nombre largo corregido. |

Ambos MP4 descargados desde el navegador tienen video H.264 y audio AAC,
14,6 segundos. El vertical mide 1080×1920 y el horizontal 1920×1080.
La duración objetivo de 10 s es una indicación del brief: el fixture produce
su narración y montaje de 14,6 s.

## Evidencia

Todas las capturas provienen de la app en el navegador integrado. Los archivos
de [evidencia de fase 6](evidencia/frontend-fase6/) incluyen:

| Vista | Claro | Oscuro |
| --- | --- | --- |
| Login móvil | [Captura](evidencia/frontend-fase6/login-claro-movil.jpg) | [Captura](evidencia/frontend-fase6/login-oscuro-movil.jpg) |
| Material móvil | [Captura](evidencia/frontend-fase6/material-claro-movil.jpg) | [Captura](evidencia/frontend-fase6/material-oscuro-movil.jpg) |
| Ajustes móvil | [Captura](evidencia/frontend-fase6/ajustes-claro-movil.jpg) | [Captura](evidencia/frontend-fase6/ajustes-oscuro-movil.jpg) |
| Trabajo móvil | [Captura](evidencia/frontend-fase6/trabajo-claro-movil.jpg) | [Captura](evidencia/frontend-fase6/trabajo-oscuro-movil.jpg) |
| Montaje móvil | [Captura](evidencia/frontend-fase6/montaje-claro-movil.jpg) | [Captura](evidencia/frontend-fase6/montaje-oscuro-movil.jpg) |
| Montaje tablet | [Captura](evidencia/frontend-fase6/montaje-claro-tablet.jpg) | [Captura](evidencia/frontend-fase6/montaje-oscuro-tablet.jpg) |
| Montaje escritorio | [Captura](evidencia/frontend-fase6/montaje-claro-escritorio.jpg) | [Captura](evidencia/frontend-fase6/montaje-oscuro-escritorio.jpg) |
| Nombre largo a 320 px | [Captura](evidencia/frontend-fase6/nombre-largo-claro-320.jpg) | [Captura](evidencia/frontend-fase6/nombre-largo-oscuro-320.jpg) |

Datos verificables: [URLs y recorridos](evidencia/frontend-fase6/recorridos.json),
[mediciones de layout](evidencia/frontend-fase6/layout.json),
[foco](evidencia/frontend-fase6/foco.json),
[contraste](evidencia/frontend-fase6/contraste.json) y
[slider renderizado](evidencia/frontend-fase6/slider-contraste.json).
MP4 guardados: [móvil](evidencia/frontend-fase6/video-movil.mp4) y
[escritorio](evidencia/frontend-fase6/video-escritorio.mp4).
Metadatos independientes: [ffprobe móvil](evidencia/frontend-fase6/ffprobe-movil.json)
y [ffprobe escritorio](evidencia/frontend-fase6/ffprobe-escritorio.json).

## Pruebas complementarias

Para ejecutar la suite con origen configurado, en otra terminal con el mismo perfil:

```powershell
$env:QA_DATABASE_NAME = 'delta_frontend_qa_fase6'
$env:QA_PORT = '3137'
pnpm qa:browser
pnpm test:frontend:phase4
```

| Comando o comprobación | Resultado | Registro |
| --- | --- | --- |
| `pnpm install --frozen-lockfile` | Correcto; cliente Prisma generado. | [Log](evidencia/frontend-fase6/install.txt) |
| `pnpm qa:prepare:all` | Correcto; base nueva, tres migraciones aplicadas y fixtures completos. | [Log](evidencia/frontend-fase6/prepare.txt) |
| Segunda preparación | Correcta; sin migraciones pendientes, cuatro proyectos importados sin cambios y datos de QA conservados. | [Log](evidencia/frontend-fase6/prepare-repeat.txt) |
| `pnpm check` final | Correcto: ESLint, tipos y build. | [Log](evidencia/frontend-fase6/check.txt) |
| `pnpm qa:browser` final, origen 3137 | 3 aprobados, 0 fallos, 0 omitidos; 112,33 s. | [Log](evidencia/frontend-fase6/suite-browser.txt) |
| `pnpm test:frontend:phase4` | 1 aprobado, 0 omitidos. | [Log](evidencia/frontend-fase6/unit.txt) |
| Recarga del montaje en producción | Cero errores y avisos de consola en la pestaña final. | [Registro](evidencia/frontend-fase6/console-final.json) |

La suite complementaria usa Chrome mediante Puppeteer y comprueba además
CSRF, validaciones, errores HTTP simulados, edición de las cinco etapas,
carga de medios, cancelación, papelera y restauración; estilos, preferencias
y asistente; reproducción, descarga parcial HTTP 206, vencimiento automático,
nuevo montaje y recuperación tras un fallo de medios.

La primera pasada detectó el desbordamiento y un timeout al abrir la biblioteca
de Alice. Ese timeout no se reprodujo: el ingreso funcionó en el navegador
integrado y el recorrido general pasó en las dos ejecuciones posteriores.
La siguiente pasada encontró la diferencia de espacios en la hora de vencimiento.
Los registros anteriores se conservan para distinguir los hallazgos del resultado
final: [primera pasada](evidencia/frontend-fase6/suite-browser-inicial.txt),
[hidratación](evidencia/frontend-fase6/suite-browser-hidratacion.txt),
[detalle en desarrollo](evidencia/frontend-fase6/hidratacion-antes.json) y
[recarga corregida](evidencia/frontend-fase6/hidratacion-despues-dev.json).

## Pendientes y límites

- Los motores de IA reales, sus credenciales, modelos y tarifas quedan para
  una tarea posterior, según el alcance acordado.
- El build conserva dos avisos preexistentes de Turbopack al trazar accesos
  dinámicos del proveedor Codex (`spawn` y `realpath`). No impiden compilar.
- La importación avisa sobre imágenes inválidas del Demo histórico. Se conserva
  ese fixture; los recorridos de video usan medios nuevos y válidos.
- Móvil y tablet se comprobaron con viewport del navegador integrado; no se
  ensayó un teléfono físico ni un teclado virtual del sistema.
