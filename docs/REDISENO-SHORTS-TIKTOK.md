# Rediseño para YouTube Shorts y TikTok

## Alcance implementado

La ruta principal es `/shorts`. El mismo estudio permite escribir la idea,
elegir duración y estilo, iniciar la producción, seguir el trabajo, reproducir
y descargar el resultado, consultar guion y fuentes, y seleccionar otros
videos sin salir de la pantalla. La selección se conserva en `?proyecto=...`.
Se aplican el logo y los componentes, colores y temas de DESIGN.md.
Los datos anteriores y su editor continúan disponibles en `/studio`.

El selector ofrece 30, 45 y 60 segundos: 6, 9 o 12 escenas de cinco segundos.
El formato es vertical 1080 × 1920 a 30 fps, con subtítulos, movimientos de
cámara y fundidos. No se agrega una placa final que extienda esa duración.
La nueva entrada no admite imágenes de referencia. Los estilos disponibles
son ilustración editorial, ilustración 3D y cómic; son imágenes estáticas
con movimiento de cámara y transiciones, según la elección del usuario.

## Producción

1. Codex investiga la idea mediante búsqueda web en vivo y devuelve fuentes,
   incertidumbres, guion, dirección de cada escena y datos para publicar.
   La etapa requiere evidencia del uso de la herramienta web y al menos dos
   fuentes en el documento. Esto no reemplaza la revisión editorial humana
   de los enlaces o afirmaciones antes de publicar.
2. Cartesia sintetiza cada bloque por separado. FFmpeg ajusta su duración
   a cinco segundos y conserva las marcas de palabras para subtítulos.
   Si el texto necesita una aceleración superior a 1,8 veces, se rechaza
   para permitir acortarlo en lugar de cortar palabras.
3. Seedream 5.0 Flash vía OpenRouter genera las ilustraciones originales.
   Los proyectos de shorts omiten referencias y moodboards aprobados.
4. Codex define tempo, secuencia de notas y carácter instrumental.
   El motor local sintetiza una base musical sencilla a partir de ese plan;
   no utiliza un catálogo comercial ni un proveedor adicional de música.
5. El compositor aplica acercamientos, alejamientos o panorámicas, fundidos,
   subtítulos y mezcla de música y narración, y entrega el MP4 descargable.

Las exportaciones tienen vencimiento. El botón de volver a montar reutiliza
los materiales generados y el montaje existente. La publicación en YouTube
o TikTok es manual: la interfaz entrega título, descripción y hashtags.

## Codex con la suscripción de ChatGPT

El servidor necesita Codex CLI instalado. Desde la pantalla inicial, abrí
**Conexiones del estudio** y presioná **Conectar con ChatGPT**.
El backend inicia el acceso oficial por código de dispositivo mediante Codex
App Server. Abrí el enlace oficial, autorizá la cuenta e ingresá el código.
El estudio consulta el resultado automáticamente. La autorización requiere
que el acceso por código esté habilitado en Seguridad de ChatGPT o en los
permisos del workspace. También permite cancelar y desconectar desde la UI.

No se requiere ejecutar comandos para el acceso habitual. El comando
`pnpm codex:login` se conserva como alternativa de mantenimiento.

Las credenciales quedan en `.local/codex/<studioId>` o en la ubicación privada
configurada para ese estudio. `STUDIO_CODEX_HOME_ROOT` permite cambiar la raíz
con una ruta absoluta. El reset crea un estudio nuevo: se debe conectar su
sesión nueva; el reset de Prisma no borra los archivos locales de sesiones.

No se usa la cookie del navegador ni se copia la sesión de Codex desktop.
El CLI reutiliza su propio inicio de sesión con ChatGPT. Cada ejecución
usa un directorio temporal, sandbox de solo lectura, sin shell, hooks,
reglas locales ni servidores MCP. La búsqueda web se habilita únicamente
para la investigación del guion. No se ejecuta código producido por Codex:
el plan musical y la dirección visual son datos validados.

La suscripción aporta los límites de uso y modelos que admita la cuenta;
no implica acceso ilimitado ni créditos de OpenRouter o Cartesia.
El modelo y el esfuerzo se eligen debajo de la idea, con el catálogo devuelto por Codex para esa cuenta. El servidor rechaza combinaciones no ofrecidas y guarda la elección en el guion del proyecto.

## Costos de imágenes

La ficha consultada de Seedream 5.0 Flash indica un precio desde USD 0,018
por imagen. Para una imagen por escena:

| Duración | Imágenes | Estimación desde |
| --- | --- | --- |
| 30 s | 6 | USD 0,108 |
| 45 s | 9 | USD 0,162 |
| 60 s | 12 | USD 0,216 |

Son referencias de imágenes, no el precio final del video. La tarifa efectiva,
los reintentos y Cartesia se contabilizan por separado. Los movimientos,
transiciones y la base musical usan procesamiento local. Seedream se eligió
por la preferencia expresada; no se afirma que sea el modelo más barato de
todo el catálogo. La ficha de FLUX.3 Image Klein consultada parte de USD 0,008.

## Referencia y fuentes técnicas

Se examinó el video y su transcripción. Se tomó el recorrido idea →
investigación → guion → voz/escenas → montaje y la consulta de resultados
desde el estudio. La referencia utiliza escenas 3D; esta implementación
utiliza ilustraciones con cámara y transiciones para reducir el costo.

- [Video de referencia](https://www.youtube.com/watch?v=2drvLH-3o0Q&t=41s).
- [Seedream 5.0 Flash](https://openrouter.ai/bytedance-seed/seedream-5-0-flash).
- [FLUX.3 Image Klein](https://openrouter.ai/black-forest-labs/flux-3-image-klein).
- [Autenticación de Codex](https://developers.openai.com/codex/auth).
- [Codex sin interacción](https://developers.openai.com/codex/noninteractive).
- [Configuración de Codex](https://developers.openai.com/codex/config-reference).

## QA y pendientes

Prueba aislada: `http://127.0.0.1:3140/shorts`, base
`delta_frontend_qa_shorts`, proveedores fixture, login y PostgreSQL reales.
La cuenta de prueba admin usa las credenciales de desarrollo del seed.
La aplicación normal usa `http://127.0.0.1:3000/shorts` al iniciar `pnpm dev`.

Los fixtures avisan que no investigan internet ni generan voz o imágenes
reales. Las fuentes quedan vacías; no se muestran enlaces ficticios.
La base musical, los movimientos y el MP4 se componen localmente.

Pruebas reproducibles:

```powershell
pnpm test:shorts
$env:STUDIO_BROWSER_TEST_ORIGIN = 'http://127.0.0.1:3140'
pnpm test:shorts:http
$env:QA_DATABASE_NAME = 'delta_frontend_qa_shorts'
$env:QA_PORT = '3140'
pnpm qa:browser
```

La prueba HTTP requiere un short de 30 s terminado con admin, creado desde
el navegador. Verifica login, CSRF, aislamiento, presets 45/60 s, rechazo
de referencias, resolución, pista de audio y duración del MP4 mediante
ffprobe. Los archivos inspeccionados quedan en `.local/shorts-verification/`.

Resultados del cierre, 2 de diciembre de 2026:

| Comprobación | Resultado |
| --- | --- |
| `pnpm check` | ESLint, TypeScript y build de producción correctos |
| `pnpm test:shorts` | 3 pruebas correctas, ninguna omitida |
| `pnpm test:shorts:http` | 1 prueba correcta, ninguna omitida |
| `pnpm qa:browser` | 3 recorridos correctos, ninguno omitido |
| Navegador integrado | Login admin, idea vacía, selector, creación, progreso, guion, fuentes, publicación, galería, recarga y reproducción |
| MP4 inspeccionado | 30,000 s, 1080 × 1920, video y audio; coincide con el reproductor |
| Pantalla móvil | 390 px, sin desbordamiento horizontal; temas claro y oscuro |

La vista previa avanzó durante la reproducción, sin errores de consola.
FFmpeg confirmó audio distinto de silencio en la mezcla del fixture:
volumen medio −42,1 dB y máximo −29,2 dB. La voz del fixture continúa
siendo silenciosa; la pista audible corresponde a la base musical.
Los presets 45/60 se verificaron por esquema, cantidad de escenas, duración
de música y configuración persistida. El MP4 completo inspeccionado es de
30 segundos; no se presentan los otros dos como exportaciones ya probadas.

Evidencia del navegador integrado:

- [Escritorio oscuro](evidencia/shorts/desktop-oscuro.jpg).
- [Escritorio claro](evidencia/shorts/desktop-claro.jpg).
- [Móvil oscuro](evidencia/shorts/movil-oscuro.jpg).
- [Móvil claro](evidencia/shorts/movil-claro.jpg).
- [Build y comprobaciones](evidencia/shorts/qa-check.txt).
- [Pruebas del pipeline](evidencia/shorts/qa-unit.txt).
- [Prueba HTTP y MP4](evidencia/shorts/qa-http.txt).
- [Suite de navegador](evidencia/shorts/qa-browser.txt).
- [Metadatos ffprobe](evidencia/shorts/ffprobe.json).

La auditoría complementaria `react-doctor --verbose --diff` analizó 210
archivos del árbol de cambios acumulado y reportó 48/100 con 118 advertencias.
Incluye complejidad, APIs antiguas de Zod y recomendaciones de paralelismo
en componentes, servicios y repositorios existentes. Algunas operaciones
secuenciales dependen de autorización o transacciones: no se paralelizaron
siguiendo una advertencia genérica. El resultado no se presenta como una
auditoría limpia; queda pendiente una revisión amplia de esas advertencias.
El [informe completo](evidencia/shorts/qa-react-doctor.txt) conserva los
diagnósticos, separado de las pruebas funcionales aprobadas.

Pendiente de validación externa: completar el inicio de sesión de ChatGPT
con la cuenta del usuario, verificar el modelo disponible en su plan,
configurar OpenRouter y Cartesia y su tarifa real, y ejecutar una producción
real para revisar fuentes, calidad de ilustraciones y voz. El QA simulado
no demuestra el resultado ni el costo efectivo de esos proveedores.
