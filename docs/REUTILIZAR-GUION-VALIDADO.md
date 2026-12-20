# Reutilizar el guion validado al continuar

Corrección finalizada el 3 de diciembre de 2026, sobre el proyecto existente en el
puerto 3000. No se iniciaron trabajos reales nuevos ni se cambiaron modelo,
esfuerzo, claves o voz.

## Causa comprobada

El trabajo `25a2ae18-cdb5-422f-b0a0-e56448a06ac8` generó correctamente solo
Guion, con GPT-6 Luna y esfuerzo Medio. Publicó la versión 1 con seis bloques.
El trabajo posterior `531581bd-e813-40b0-9f11-ad44579ab2d0` programó Guion,
Voz, Revisión de audio, Imágenes, Composición y Montaje, pero falló en Guion.

La versión válida guardó parámetros de guion con `modelo` y `esfuerzo`.
El estado actual agregó `guion_propio: false` y `prompt_general: ""`, los
valores neutros que envía Guardar indicaciones del editor. Modelo y esfuerzo
coinciden con la versión activa. Esas dos propiedades adicionales alteraban
la firma aunque no representaran una instrucción diferente.

| Comprobación | Antes de corregir | Después |
| --- | --- | --- |
| Versión activa de Guion | 1 | 1, conservada |
| Firma guardada | `3d714abd34cfa50e` | `3d714abd34cfa50e` |
| Firma calculada del estado | `8e31005069b943ff` | `3d714abd34cfa50e` |
| Estado | Obsoleto | Listo |
| Plan pendiente de video | Incluía Guion | Empieza en Voz |
| Plan pendiente de Voz | Incluía Guion | Voz y Revisión de audio |

La comparación utiliza los parámetros de la versión publicada, los parámetros
actuales, los pasos y ajustes guardados en ambos trabajos. No hay un historial
de cada guardado intermedio del formulario; no se inventó una cronología de
esos clics. La diferencia neutra se reprodujo en una base temporal.

El diagnóstico privado del segundo trabajo contiene `SHORT_PLAN_INVALID`,
categoría validación y `invalid_value` en `bloques[0..5].camara`. No fue un
timeout. El resultado inválido no reemplazó los seis bloques de la versión 1.

## Corrección de firmas

`signatureParameters` compara únicamente los dos valores neutros de Guion
contra la representación de su versión activa. No ignora indicaciones con
contenido, `guion_propio: true`, cambios de modelo, bloques ni dependencias.
Tampoco interpreta `null` como un valor por defecto.

La misma regla se aplica al leer firmas, guardar parámetros y planificar
overrides. Al publicar una regeneración, la instantánea de parámetros usa la
misma representación que su firma, para que la nueva versión no nazca obsoleta.
El modo explícito de volver a generar continúa programando Guion.

No se reescribieron parámetros, firmas, trabajos ni versiones de la base del
usuario. El ajuste de comparación permite reconocer su versión válida.
La salida guardada coincide con la de la versión activa y vuelve a pasar
la validación estricta: seis bloques y cámaras `acercar`, `alejar`, `panorama`.

## Salida estructurada para las cámaras

El CLI instalado declara `codex exec --output-schema <FILE>` en su ayuda local.
La llamada del guion ahora entrega un JSON Schema generado desde el mismo
esquema Zod usado para validar la respuesta. El enum de `camara` admite
exactamente `acercar`, `alejar` o `panorama`. El esquema se escribe en el
directorio temporal privado de esa ejecución y se elimina al terminar.

La validación posterior se conserva: aunque el proveedor entregue otra cámara,
se rechaza la nueva respuesta y permanece la versión válida anterior. No se
agregaron traducciones ambiguas, aliases ni un valor libre como alternativa.
La transmisión del esquema se verificó con el CLI de prueba; no se realizó
otra llamada real al modelo para comprobar cómo responde a ese esquema.

## QA y evidencia

- `pnpm test:shorts:errors`: tres pruebas aprobadas, con regresiones ampliadas
  para cámaras inválidas, guardados neutros, deriva histórica de parámetros,
  continuación, regeneración explícita y publicación de firma estable.
- La integración usa PostgreSQL temporal y un ejecutable falso de Codex.
  Comprueba que un intento posterior con cámaras inválidas conserva la versión
  anterior y que el plan sigue empezando en Voz. No ejecuta voz ni imágenes.
- Cambiar indicaciones, activar guion propio, cambiar modelo o modificar el
  brief invalida como corresponde. Restaurar valores equivalentes recupera
  el estado vigente. Los cambios de modelo de esta prueba ocurren solo en
  su base temporal, nunca en el proyecto del usuario.
- `pnpm test:shorts`: siete pruebas existentes aprobadas.
- `pnpm check`: lint, TypeScript y build aprobados; compilación aislada.
- Navegador integrado del chat: versión 1 de Guion en Listo, seis bloques
  conservados; preflight de video con **Voz · Revisión de audio · Imágenes ·
  Composición · Montaje**; preflight desde Voz con **Voz · Revisión de audio**.
  Se cerraron ambos diálogos con Volver. Cero errores de consola.
- El proyecto conserva tres trabajos históricos; no se encoló uno nuevo.

Capturas: [preflight de video](evidencia/reutilizar-guion/preflight-video.jpg)
y [preflight de voz](evidencia/reutilizar-guion/preflight-voz.jpg).

## Voz pendiente de elegir

El proyecto no tiene un `voz_id` elegido y guardado; el campo ID de voz del
editor está vacío. El código usaría su voz predeterminada para el idioma.
Si el usuario quiere una voz específica, falta elegirla y guardarla en Voz.
No se cambió ese dato ni se consultó Cartesia para validar la voz predeterminada.

## Archivos

- `src/server/domain/signature-parameters.ts`
- `src/server/domain/project-view.ts`
- `src/server/repository/project.repository.ts`
- `src/server/repository/generation.repository.ts`
- `src/server/services/project.service.ts`
- `src/server/services/job.service.ts`
- `src/schemas/short.schema.ts`
- `src/server/pipeline/short-script.ts`
- `src/server/providers/codex.ts`
- `pruebas/shorts/fake-codex-errors.mjs`
- `pruebas/shorts/worker-errors.test.ts`
- Este informe, sus capturas y el enlace del README.
