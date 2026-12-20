# Landing y conexiones por modal

Actualización posterior: la tarifa de Cartesia, los precios por etapa y los
presupuestos fueron retirados. Cartesia solo pide la API key y el video
muestra un total aproximado al terminar. El comportamiento vigente y su QA
están en [Costo final sin configuración](COSTO-FINAL-SIN-CONFIGURACION.md).
Las referencias a tarifa en este documento registran la entrega anterior.

Entrega del 2 de diciembre de 2026. URL de desarrollo:
<http://127.0.0.1:3000/shorts>. Se inició `pnpm dev` después de que el usuario
detuviera su instancia. Web y worker quedan ejecutándose sobre los datos de
desarrollo existentes; no se ejecutó un reset ni se modificó `.env`.

## Interfaz

La barra superior contiene la marca Delta Labs, el selector claro/oscuro y
el cierre de sesión. Se eliminó el sidebar del shell compartido. La idea
ocupa el primer recuadro, seguida de modelo, esfuerzo, duración y estilo.
Las duraciones continúan siendo 30, 45 y 60 segundos, con escenas de cinco
segundos y salida vertical. Los colores y las tipografías siguen `DESIGN.md`.

Debajo aparecen tres botones de conexión y la colección de shorts del
estudio. Los videos tienen tarjetas verticales; abrir una muestra el video,
progreso, guion, fuentes y publicación en un modal, sin una columna de texto
permanente. La colección permite cargar páginas adicionales de 24 videos.
Los proyectos anteriores siguen accesibles desde el enlace del pie.

Framer Motion controla entradas, interacción al pasar el puntero y presionar,
apertura de modales y los elementos decorativos del encabezado. La preferencia
de movimiento reducido desactiva el movimiento decorativo continuo y las
transformaciones de Motion. Los botones compartidos tienen transiciones.

## Configuración y persistencia

Cada servicio abre `GenericModal`, una composición reutilizable sobre el
`Dialog` de Radix existente. Los modales mantienen foco, cierran con Escape
y devuelven el foco al botón que los abrió. Los formularios no aparecen en
la landing. Durante una operación de guardado no se puede cerrar el modal.

- Cartesia: API key y tarifa de su plan en USD por carácter.
- OpenRouter: API key para imágenes.
- Codex: botón **Iniciar sesión en Codex**, sin pedir contraseña de ChatGPT
  en la app. Abre el acceso oficial de OpenAI/ChatGPT y consulta el resultado.
  Si se bloquea la ventana, ofrece **Continuar en ChatGPT**. Al completar el
  acceso, el estado se actualiza y la ventana administrada vuelve al estudio.
  El flujo permite cancelar y desconectar.

La idea y los selectores permanecen deshabilitados hasta completar las tres
conexiones, la tarifa y el catálogo de modelos de Codex. El backend también
exige esa configuración. El modo fixture usa el mismo bloqueo y conexiones
de prueba explícitas. Guardar una clave confirma persistencia; **Comprobar**
consulta los proveedores para verificar que acepten la credencial.

Las claves de proveedores continúan cifradas en PostgreSQL y vinculadas al
estudio. No se devuelven en los campos ni en las respuestas. Si existe
`STUDIO_SECRET_KEY`, se usa esa clave maestra de 32 bytes en Base64. Si no
existe, se crea una sola vez `.local/secrets/providers.key`, fuera de Git y
de los recursos públicos. `STUDIO_SECRET_FILE` permite una ruta absoluta
alternativa. Una clave maestra configurada pero inválida produce error:
no se reemplaza silenciosamente.

Conservá el archivo maestro junto con el respaldo de la base y compartí el
mismo almacén entre web y worker. Borrarlo o cambiarlo impide descifrar las
credenciales existentes. La sesión de Codex se conserva en su directorio
privado por estudio; no utiliza la sesión de este chat. Los modelos y
esfuerzos disponibles se consultan a esa cuenta y su preferencia se conserva
en el navegador y en cada proyecto generado.

## QA de esta entrega

Toda interacción de navegador se realizó con el navegador integrado del chat
sobre el puerto **3000**. No se ejecutó `qa:browser` ni otra automatización de
navegador externa. Los resultados de entregas anteriores no se cuentan aquí.

| Comprobación | Resultado |
| --- | --- |
| Landing sin sidebar ni formularios de API key visibles | Aprobada; DOM con cero elementos `aside` y cero campos de contraseña fuera de modales |
| Idea, generación y selectores bloqueados sin conexiones | Aprobada |
| Modales de Cartesia, OpenRouter y Codex | Aprobada apertura y cierre |
| Foco dentro del modal, Escape y retorno al disparador | Aprobada con Cartesia |
| Clave con espacios y mostrar/ocultar clave | Aprobada validación local; no se guardó una clave de prueba en el estudio real |
| Acceso real de Codex | Abrió `auth.openai.com/log-in`; cancelación comprobada sin autorizar una cuenta |
| Login y logout con `admin` | Aprobados; sesión de desarrollo abierta al finalizar |
| Tema claro/oscuro y recarga | Aprobados; tema conservado |
| Escritorio de 1440 × 1000 y móvil de 390 × 844 | Aprobados sin desbordamiento horizontal; modal de Cartesia contenido en el viewport móvil |
| Consola de la pestaña final | Cero errores tras corregir una discrepancia de hidratación del icono del tema |
| `pnpm check` | Lint, TypeScript y build de producción aprobados; build aislado en `.next-fixture/landing-review` |
| `pnpm test:shorts` | 7 aprobadas, 0 fallidas, 0 omitidas |
| Prueba existente `pruebas/fase5/provider-secret.test.ts` | 1 aprobada; cifrado y aislamiento entre estudios |
| `git diff --check` | Sin errores de whitespace |

La prueba del nuevo almacén verifica que un segundo proceso recupera y abre
una credencial cifrada con el mismo archivo maestro. También comprueba el
rechazo de otro estudio y de una clave maestra de entorno inválida. La suite
de conexión cubre acceso por navegador, cancelación, URL no confiable y
notificaciones tardías. Los recorridos complementarios existentes se
adaptaron al shell sin sidebar, pero no se ejecutaron con un navegador externo.

## Evidencia

Capturas reales del navegador integrado, sin credenciales visibles:

- [Escritorio oscuro](evidencia/landing/oscuro-desktop.jpg).
- [Escritorio claro](evidencia/landing/claro-desktop.jpg).
- [Móvil oscuro](evidencia/landing/oscuro-mobile.jpg).
- [Móvil claro](evidencia/landing/claro-mobile.jpg).
- [Modal de Cartesia en móvil](evidencia/landing/modal-cartesia-mobile.jpg).

## Pendientes de uso real

La cuenta de desarrollo está sin conexiones y sin shorts. Falta ingresar sus
claves reales de Cartesia y OpenRouter, la tarifa del plan y completar el
login de Codex. No se ejecutó generación paga ni se autorizó una cuenta de
ChatGPT durante este QA. Por lo tanto, el regreso después de una autorización
real, el catálogo de esa cuenta, la galería poblada, su paginación y la
reproducción de un short nuevo requieren una comprobación con esas conexiones.
No se introdujeron videos ni credenciales sintéticas en sus datos para
presentar esos estados como verificados.
