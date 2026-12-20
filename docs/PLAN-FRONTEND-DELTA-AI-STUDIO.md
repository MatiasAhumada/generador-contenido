# Plan de implementación del frontend de Delta AI Studio

## Objetivo y alcance

Entregar una aplicación Next.js que el usuario pueda levantar desde `delta-ai-studio/`, abrir en el navegador integrado del chat e iniciar sesión con una cuenta de desarrollo. Desde ahí debe poder recorrer, crear y editar proyectos de prueba y comprobar los estados del estudio. Usar PostgreSQL y la autenticación del proyecto. Para los recorridos que requieren generación, usar los proveedores simulados que ya tiene el worker.

La integración con credenciales y servicios de IA reales queda para una etapa posterior. El plan incluye selección de modelo, voz, referencias y estados de generación donde ya tienen contrato. La UI debe indicar cuándo la ejecución es simulada y mostrar resultados que provengan efectivamente del fixture. Los MP4 de prueba se entregan usando la exportación temporal que ya existe.

Implementar y revisar **una fase por vez**. Cada fase incluye entrega, QA de navegador y un criterio de cierre que el usuario puede revisar antes de pedir la siguiente.

## Base del proyecto

- La app está en `delta-ai-studio/` y ya tiene rutas React para login, biblioteca, editor, estilos, configuración, trabajos, papelera y asistente. Reutilizar las rutas y los servicios vigentes. Mantener el acceso directo por URL, los destinos seguros de login y los contratos entre UI y API. [Recorrido actual y comandos](ESTUDIO-NEXT.md) · [Scripts del proyecto](../package.json).
- El proveedor de tema ya usa `next-themes`. El control actual es un botón de icono. Reemplazarlo por un **Switch de shadcn/ui** compartido por el login y la navegación privada. Los estilos globales usan hoy Manrope y DM Sans. Alinearlos con la tipografía de marca al aplicar el sistema visual. [Tema actual](../src/components/studio/theme.tsx) · [Tokens actuales](../src/app/globals.css).
- El archivo de imagen que usa `Brand` difiere del PNG adjunto. Usar el `logo.png` entregado para la marca de la UI, preservando su transparencia y proporciones. La misma marca aparece en el login y en el área privada. [Componente de marca](../src/components/studio/brand.tsx).
- La suite existente de fase 6 usa Puppeteer para el recorrido de regresión. Adaptar sus selectores a la semántica de los controles que cambien y usarla como complemento de la revisión interactiva. [Suite de navegador](../pruebas/fase6/studio.test.ts).

## Dirección visual y convenciones

Aplicar `frontend-design` en la implementación y usar `DESIGN.md` y `logo.png` adjuntos como referencias de marca. Mantener un estudio editorial de producción de video. En la biblioteca se priorizan los proyectos y la acción para crear uno. En el editor se priorizan la escena o el recurso que se está trabajando, el ajuste correspondiente y el próximo paso. En móvil, presentar esos elementos en un orden vertical claro. En pantallas amplias, convivir con la previsualización y el contexto del proyecto sin duplicar acciones.

- **Marca.** Plus Jakarta Sans para títulos e Inter para texto y controles, con escala mobile first. Aplicar el ritmo de 8 px, los radios y la jerarquía de elevación del sistema. Reservar el violeta Delta para acciones, foco y selección. Usar superficies claras suaves y carbón azulado en oscuro, con capas tonales y contraste legible. El logo transparente se apoya directamente sobre la superficie de cada tema, sin pastilla ni sobre fondo violeta.
- **Temas.** Centralizar tokens semánticos de superficies, texto, bordes, acciones, foco y estados para ambos temas. Extenderlos a menús, diálogos, tooltips, campos, skeletons, errores, estados seleccionados y progreso. Conservar un único proveedor de tema a nivel raíz. El Switch tiene una etiqueta accesible estable, **Modo oscuro**. Activado aplica oscuro y desactivado aplica claro. Mantener oscuro como valor inicial cuando no existe una preferencia. La elección se conserva al recargar y al entrar o salir de sesión en el mismo navegador. Verificar el primer render y evitar saltos de posición, destellos de tema y errores de hidratación.
- **Componentes.** Seguir la sección técnica de `prompt-base-tecnico-y-flujo-de-tickets.md`. Usar shadcn/ui, las primitivas locales y variantes semánticas con CVA donde apliquen. Tailwind organiza layout y responsive. Reutilizar componentes, iconos, formularios, tokens y patrones de error del proyecto. Empezar por móvil y ampliar a tablet y escritorio. Toda acción debe tener una etiqueta o nombre accesible, foco visible y feedback de su resultado.
- **Next y contratos.** Leer las instrucciones de `AGENTS.md` y las guías del Next instalado antes de editar. Usar TypeScript estricto, Server Components por defecto e interacción en componentes hoja. Mantener validación Zod, Axios para llamadas HTTP del cliente y manejo de errores existente. Aprovechar los servicios desde servidor donde ya sean la vía de acceso. Conservar sesión, CSRF, aislamiento por estudio y validación en el backend.

El alcance excluye los flujos de Jira y las pruebas con gstack/GStack. La aprobación visual y funcional de cada fase se hace prioritariamente en el **navegador integrado del chat**.

## Protocolo de QA para cada fase

1. **Preparar datos de prueba.** Desde `delta-ai-studio/`, verificar que `DATABASE_URL` apunte a una base descartable de desarrollo y usar rutas propias para medios y temporales. Aplicar `pnpm db:deploy`. Para una instalación vacía, usar el comando interactivo `pnpm operator:create`. Para recorridos con proyectos y cuentas predecibles, usar el fixture de fase 2. Usar cuentas sintéticas y una base que se pueda volver a preparar de forma reproducible. [Alta del operador](../src/server/cli/create-operator.ts) · [Preparación del fixture](PERSISTENCIA-E-IMPORTACION-NEXT.md#ensayo-reproducible).
2. **Arrancar y abrir la app.** Configurar `STUDIO_PROVIDER_MODE=fixture` para web y worker. Usar almacenamiento local de prueba con las variables R2 vacías o el servidor S3 simulado cuando corresponda. Mantener las credenciales reales fuera del entorno de QA. Desde la carpeta de la app, ejecutar `pnpm dev` y abrir la URL local con el navegador integrado del chat. Si el puerto difiere del predeterminado, alinear `STUDIO_ORIGIN` con el origen abierto. Probar primero `/api/health` y entrar por `/login`. [Arranque local](BACKEND-NEXT.md#desarrollo-local) · [Ejemplo de prueba con fixtures](ESTUDIO-NEXT.md#prueba-de-navegador).
3. **Ejecutar un recorrido real en la interfaz.** Navegar, hacer clic, llenar formularios y comprobar la respuesta visible. Verificar el dato tras recargar cuando la acción deba persistir. Validar la ruta directa y la navegación con Atrás. Revisar la consola y las solicitudes de la fase si la herramienta integrada permite inspeccionarlas. Registrar estados rechazados y cómo se recupera el usuario.
4. **Revisar diseño en ambos temas y tamaños.** Empezar en móvil, alrededor de 390 px. Probar tablet a 768 px y escritorio a 1440 px. Revisar 320 px en login, formularios y diálogos críticos. Comprobar lecturas largas, acciones táctiles, foco, teclado, contraste, overlays, ausencia de scroll horizontal y respeto por el movimiento reducido. Si el navegador integrado no ofrece un tamaño concreto, registrar el viewport observado y completar ese tamaño con la suite Puppeteer existente. Indicar qué verificación se hizo en cada navegador.
5. **Guardar evidencia y cerrar la fase.** Entregar las capturas clave en claro y oscuro, los pasos recorridos, resultado esperado y observado, tamaño real y hallazgos. Agregar el resultado de `pnpm check` y de las suites afectadas. Ajustar el código y repetir el caso si hay fallos. Registrar con precisión los casos bloqueados o sin ejecutar. Una fase queda lista para revisión cuando sus criterios están comprobados y la pantalla sigue utilizable desde el navegador.

Para el recorrido automatizado existente, configurar `STUDIO_BROWSER_TEST_ORIGIN` con el origen del fixture antes de ejecutar `pnpm test:phase6`. Comprobar que la prueba efectivamente se ejecutó, porque el script la omite cuando falta esa variable.

## Fase 0. Línea base y datos de QA

**Implementar.** Confirmar el estado actual de la app y producir un inventario corto de pantallas, acciones disponibles y datos necesarios por fase. Preparar el entorno de prueba reproducible con una cuenta de un estudio vacío y otra de un estudio con proyecto y estilo sintéticos. Establecer la URL para que el usuario pueda revisar el trabajo.

**QA en navegador.** Abrir la app integrada, entrar y salir con una cuenta sintética, recorrer `/studio` y el editor disponible. Verificar acceso directo sin sesión, vista vacía y vista con datos. Capturar login, biblioteca y editor actuales para comparar después. Anotar cualquier bloqueo de arranque, persistencia o navegación que afecte la implementación.

**Cierre.** El usuario tiene la URL e instrucciones para entrar con una cuenta de QA y reproducir la base. Quedan identificados los cambios de interfaz y los problemas preexistentes.

## Fase 1. Identidad Delta Labs, tema global y login

**Implementar.** Consolidar tokens y tipografía, aplicar el PNG adjunto y montar el Switch de modo oscuro en login y shell privado. Diseñar el login como una pantalla centrada en el acceso, con campos y acción legibles, errores junto al control correspondiente, estado de envío y navegación posterior. Conectar el formulario al acceso actual y conservar `/v2/login` como alias cuando corresponda.

**QA en navegador.** Probar credenciales válidas, campos vacíos, datos incorrectos y reintento, además de salida de sesión y acceso directo a una ruta protegida. Usar Tab y Espacio para operar el Switch, verificar su nombre y estado, probar los dos temas antes y después de iniciar sesión y recargar. Confirmar que el logo se vea sin fondo agregado, que campos y feedback se lean bien y que el teclado y el zoom no oculten la acción principal.

**Cierre.** La app ya permite iniciar sesión, llegar al estudio y alternar el tema completo con el Switch. Adjuntar evidencia de login móvil y escritorio en ambos temas.

## Fase 2. Navegación privada, biblioteca y ciclo de proyectos

**Implementar.** Consolidar la navegación compartida. Dar prioridad a biblioteca y nuevo proyecto. Adaptar la navegación a móvil con el patrón shadcn correspondiente. Conectar listado y creación a los contratos actuales. Incluir estados vacío, carga y error, apertura de proyectos y papelera con confirmación y recuperación.

**QA en navegador.** Pasar de una biblioteca vacía a un proyecto nuevo. Probar formulario inválido, creación válida y persistencia tras recargar. Abrir el proyecto, volver atrás, enviarlo a la papelera y restaurarlo. Navegar por teclado y probar que el menú móvil conserva foco y vuelve al activador al cerrarse. Verificar que nombres largos y listas extensas no rompan el layout.

**Cierre.** Se puede entrar, navegar, crear y recuperar un proyecto con datos del backend. El usuario puede revisar el flujo en los dos temas en móvil y escritorio.

## Fase 3. Editor mobile first

**Implementar.** Reorganizar el editor alrededor de sus secciones vigentes `Material`, `Guion`, `Voz`, `Imágenes` y `Montaje`. Mantener el proyecto y la pestaña en la URL cuando corresponda. Reutilizar los campos y contratos actuales para idea, duración, bloque de guion, configuración de voz, referencia y parámetros de montaje. Dar feedback claro al guardar, validar y cargar. Usar medios sintéticos para la previsualización cuando sea necesario.

**QA en navegador.** Editar y guardar un valor representativo de cada sección, cambiar de pestaña, recargar y verificar lo persistido. Probar un campo inválido, una referencia rechazada y el estado sin guion, voz o video. Verificar la acción existente que depende de un paso previo. Comprobar navegación por pestañas con teclado, deep links, scroll de formularios largos y relación entre vista previa y controles en tablet y escritorio.

**Cierre.** Un usuario puede preparar un proyecto y entender su estado desde la UI. Los valores guardados y los errores corresponden al backend y requieren una acción explícita para generar.

## Fase 4. Estilos, configuración y estados asociados

**Implementar.** Alinear `/estilos`, detalle de estilo y `/configuracion` con el mismo shell y tokens. Habilitar los controles de interfaz sobre operaciones vigentes, por ejemplo reutilizar un estilo, editarlo, consultar un moodboard de fixture y cambiar ajustes que el servicio admita. Mostrar el estado de los proveedores como parte de la configuración. El asistente puede revisarse con su respuesta simulada. Reservar las pruebas con credenciales y modelos reales para después.

**QA en navegador.** Abrir un estilo de prueba, modificar un valor, guardar y volver al detalle. Usar el estilo al crear un proyecto y verificar que se refleje en el editor. Probar una biblioteca vacía, errores al guardar y estados de proveedores sin configurar y simulados. Verificar la navegación, diálogos, selector de tema y feedback a través de las pantallas.

**Cierre.** El usuario puede revisar estilos y configuración con datos verificables. Las acciones ligadas a IA se identifican como simuladas en el entorno de QA.

## Fase 5. Trabajos, previsualización y entrega simulada

**Implementar.** Alinear lista y detalle de trabajos, usar el progreso y los estados del backend y conectar la cancelación. Distinguir cola, ejecución, error, cancelación, revisión cuando corresponda y resultado disponible. Mostrar la vista previa y la descarga temporal en Montaje con la acción correspondiente al estado del archivo.

**QA en navegador.** Desde el editor, pedir una generación simulada, ver el progreso, recargar en mitad del trabajo y comprobar el estado al volver. Cancelar un trabajo de prueba. En otro, esperar a que termine y reproducir o descargar el MP4. Comprobar error recuperable, ausencia y expiración mediante fixtures controlados. Revisar que el estado sea legible aunque cambie rápido, que el progreso tenga un nombre accesible y que ambas superficies funcionen en claro y oscuro.

**Cierre.** La generación de prueba se puede iniciar, seguir, cancelar y descargar desde el estudio. El recorrido usa la cola y la entrega temporal existentes.

## Fase 6. Regresión y entrega para revisión

**Implementar.** Corregir hallazgos de las fases previas y actualizar las instrucciones de instalación, arranque, login y datos de QA. Documentar las pantallas y estados que quedaron verificados. Dejar un procedimiento corto para probar la aplicación desde el navegador integrado.

**QA en navegador.** Con un entorno recién preparado, recorrer la secuencia completa en móvil y escritorio y comprobar el layout en tablet. Abrir `/login`, cambiar el Switch, entrar, crear y guardar un proyecto, abrir estilos y ajustes, generar un trabajo simulado, comprobar el resultado, volver por enlace directo y cerrar sesión. Revisar contraste, foco y ausencia de overflow. Repetir `pnpm check`, la suite de fase 6 con origen configurado y las suites adicionales que afecte el cambio.

**Cierre.** Desde `delta-ai-studio/`, el usuario levanta la app, inicia sesión y puede probar la interfaz con datos de desarrollo. Recibe URL, instrucciones de arranque, recorrido, capturas por tema y resultados de pruebas. Las pruebas con motores de IA reales quedan como una tarea posterior.

## Mensaje para iniciar cada fase en otro chat

> Usá `delta-ai-studio/docs/PLAN-FRONTEND-DELTA-AI-STUDIO.md` e implementá únicamente la fase [N] que te indique. Trabajá sobre la app Next existente en `delta-ai-studio/`. Aplicá `DESIGN.md`, el logo adjunto y las convenciones técnicas. Usá el navegador integrado del chat para el QA y la suite existente como complemento. Trabajamos sin Jira ni gstack. Mantené login y datos reales de desarrollo, con proveedores de IA simulados. Entregá la URL de prueba, evidencia en claro y oscuro, resultados de QA y cualquier pendiente antes de pasar a la fase siguiente.
