# Inicio único, acceso de Codex y selección de modelo

Este documento registra la entrega anterior. La interfaz actual reemplaza
el panel de formularios por modales, bloquea la idea hasta conectar los tres
servicios y usa el acceso de ChatGPT por navegador. Consultá
[Landing y conexiones por modal](REDISENO-LANDING-Y-MODALES.md) para el flujo,
el almacén persistente de claves y el QA vigente sobre el puerto 3000.

La pantalla `/shorts` concentra idea, configuración y resultados. Una cuenta
sin shorts ve un único formulario centrado. Al generar o seleccionar un video,
el resultado aparece al lado y la biblioteca continúa debajo. Los proyectos
anteriores y su editor siguen disponibles.

## Configuración desde la pantalla

**Conexiones del estudio** muestra por separado Codex, Cartesia, OpenRouter
y la tarifa de voz. Si falta algo en modo real, el panel se abre y no permite
generar hasta completar los requisitos. La idea se puede escribir durante
la configuración. Una vez listo, el panel queda resumido y se puede ocultar.

- Codex: **Conectar con ChatGPT**, abrir el enlace oficial e ingresar el código
  de dispositivo. La pantalla consulta la autorización y permite cancelar o
  desconectar. No es necesario ejecutar un comando de login.
- Cartesia y OpenRouter: claves desde sus formularios; no se vuelven a mostrar
  en respuestas o campos. Se usa el almacén cifrado existente.
- Tarifa de Cartesia: USD por carácter, sin asumir un precio. Se conserva el
  resto de las tarifas existentes.
- **Comprobar conexiones** valida las claves sin generar imágenes ni voz.
  Guardar una clave y que el proveedor la acepte son comprobaciones distintas.

El servidor necesita Codex instalado, acceso a PostgreSQL y una clave maestra
válida en `STUDIO_SECRET_KEY` para guardar o abrir claves cifradas. Si falta
ese almacén, el panel lo indica y deshabilita el guardado. Las claves ya
proporcionadas al servidor mediante la configuración de entorno se pueden
usar sin volver a ingresarlas. La clave maestra no se edita desde el navegador.

El acceso por dispositivo debe estar habilitado en Seguridad de ChatGPT
o en los permisos del workspace. Los límites y modelos dependen de la cuenta;
OpenRouter y Cartesia mantienen su propia facturación.

## Modelo y esfuerzo

Los selectores están debajo de la idea. En modo real se consulta `model/list`
de Codex App Server y se muestran las opciones de razonamiento de cada modelo.
Al cambiar de modelo se utiliza su esfuerzo predeterminado. La preferencia
del navegador se conserva y se valida contra el catálogo actual al recargar.

El backend verifica la combinación antes de crear el proyecto, la guarda en
los parámetros del guion y el worker la utiliza como ajuste de la generación:
investigación, guion y dirección creativa. Reintentar un proyecto conserva
su configuración guardada; los selectores del formulario preparan el siguiente.
No se inventa un catálogo real ni se aceptan modelos o esfuerzos no ofrecidos.

## Implementación del acceso

El servidor se comunica por stdio con el App Server instalado de Codex.
Inicializa la conexión, consulta `account/read`, inicia
`account/login/start` con `chatgptDeviceCode` y procesa
`account/login/completed`. La URL de autorización debe ser HTTPS y pertenecer
a `auth.openai.com`. El proyecto no recibe la contraseña de ChatGPT.

Cada estudio usa su directorio privado de Codex. Los tokens quedan en su
almacén local de autenticación y no se devuelven al navegador. Tampoco se
devuelve el email de la cuenta. Las acciones HTTP requieren sesión y CSRF;
el estudio proviene de la sesión, nunca de un identificador recibido del cliente.
El proceso de conexión no inicia threads ni turnos de generación.

Los intentos tienen un límite local de 15 minutos. Las notificaciones se
correlacionan por identificador: un intento cancelado no puede modificar
otro acceso nuevo. Hay límites de procesos e inactividad. Reiniciar el
servidor durante un intento obliga a iniciarlo nuevamente; una sesión ya
guardada se recupera desde su directorio. Esta versión usa un servidor Node
persistente y un filesystem privado compartido con el worker, como el proyecto
local existente. Un despliegue con varias réplicas requerirá coordinar los
intentos de autorización entre procesos.

El comando `pnpm codex:login` se conserva para mantenimiento. Las rutas
anteriores de acceso también delegan al nuevo flujo y dejan de pedir terminal.

## Validación del 2 de diciembre de 2026

- `pnpm check`: lint, TypeScript y build de producción.
- `pnpm test:shorts`: seis pruebas de presets, audio, investigación, protocolo
  de acceso, notificaciones tardías y bloqueo de configuración real incompleta.
- `pnpm test:shorts:http`: dos pruebas de CSRF, aislamiento entre cuentas,
  credenciales ocultas, selección persistida y MP4 vertical de treinta segundos.
- `pnpm qa:browser`: tres recorridos aprobados, sin omisiones, en una base
  recién preparada. Once pruebas aprobadas entre las tres suites.
- Navegador integrado: cancelar y volver a conectar, configurar claves
  sintéticas y tarifa, abrir selectores y comprobar esfuerzos compatibles,
  generar con GPT-6.2 Sol simulado y esfuerzo muy alto, volver a entrar y
  reproducir el MP4. Pantalla inicial y conexiones pendientes en claro y oscuro;
  vista móvil de 390 px sin desbordamiento horizontal.
- Codex instalado real: se inició App Server, se obtuvo el enlace oficial y
  un código y se canceló el acceso sin autorizar una cuenta. No se imprimió
  el código ni se ejecutó una generación real.

El video generado desde la nueva UI tiene 30 segundos, 1080 × 1920 y reproduce
sin errores de consola. El modo fixture muestra un catálogo y acceso de prueba
identificados como simulados. Sus claves sintéticas no se enviaron a proveedores.

La suite anterior mantiene la comprobación de fallo de medios y recuperación:
la prueba espera conjuntamente el mensaje de error y la ausencia de descarga
antes de restaurar la red, para evitar que la recuperación se adelante a la
aserción. Se conserva la prueba posterior de reintentar y reproducir.

Evidencia:

- [Inicio claro](evidencia/conexiones/inicio-claro.jpg).
- [Inicio oscuro](evidencia/conexiones/inicio-oscuro.jpg).
- [Faltantes claros](evidencia/conexiones/faltantes-claro.jpg).
- [Faltantes oscuros](evidencia/conexiones/faltantes-oscuro.jpg).
- [Acceso en la UI, simulado](evidencia/conexiones/acceso-ui.jpg).
- [Móvil claro](evidencia/conexiones/movil-claro.jpg).
- [Móvil oscuro](evidencia/conexiones/movil-oscuro.jpg).

Prueba final local: `http://127.0.0.1:3141/shorts`, usuario admin, contraseña admin123,
base `delta_frontend_qa_connections`, proveedores simulados. La aplicación normal
se inicia con `pnpm dev` y usa su base y configuración existentes.

Las primeras capturas y recorridos se hicieron en 3140, con
`delta_frontend_qa_shorts`. Los ensayos reiterados alcanzaron su límite de
veinte inicios de sesión por ventana de quince minutos. El cierre completo se
realizó en la base nueva de 3141, sin debilitar la protección ni modificar
las tablas de autenticación para saltarse ese límite.

Los registros del cierre se conservan junto a las capturas:
[build](evidencia/conexiones/qa-check.txt),
[pipeline y acceso](evidencia/conexiones/qa-unit.txt),
[HTTP](evidencia/conexiones/qa-http.txt),
[navegador](evidencia/conexiones/qa-browser.txt) y
[inicio real de autorización, cancelado](evidencia/conexiones/qa-codex-real.txt).

Para repetir el QA de conexiones cifradas, usar `QA_SECRET_KEY` con una clave
de prueba de 32 bytes codificada en base64 al iniciar los procesos `qa:*`.
No reemplazar la clave maestra de la aplicación normal. La prueba HTTP del
MP4 requiere una exportación vigente de 30 segundos creada con admin desde UI.

Pendiente externo: autorizar la cuenta real del usuario desde el botón,
consultar su catálogo real y producir un video con sus claves de Cartesia y
OpenRouter. La comprobación de inicio de OAuth no demuestra una autorización
completada ni acceso a un modelo concreto de esa cuenta.

Fuentes oficiales usadas para el protocolo y sus requisitos:
[Codex App Server](https://developers.openai.com/codex/app-server) y
[autenticación de Codex](https://developers.openai.com/codex/auth).
