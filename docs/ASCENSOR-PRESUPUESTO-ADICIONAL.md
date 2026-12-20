# Corrección de El ascensor: autorización adicional

Autorización `Sentinel_9edf814577248191922c32b57581c822`, 9 de diciembre de 2026. Se aplica exclusivamente al proyecto `cmxfbxhnm000ec0v0hwh6oec3`, en su estudio y slug originales. La política está en `src/server/config/project-budget-grants.ts`; no se deriva de campos editables de la tarjeta.

- Comprometido al verificar la autorización: USD 0,98580000, incluidas reservas.
- Extra autorizado: USD 1,30000000.
- Máximo acumulado fijo: USD 2,28580000. No se repone con reintentos.
- Las demás tarjetas conservan USD 1,00000000.

## Cotización sin generación

Catálogos reales consultados mediante GET, sin solicitudes facturables. Evidencia JSON local: `.local/ascensor-correction-quote.json`, consulta 2026-12-09 12:34:42 UTC; repetida desde la interfaz a las 09:37:46 de Buenos Aires con el mismo resultado.

| Pendiente | Configuración verificada | USD |
| --- | --- | ---: |
| 7 bases individuales | Seedream 5.0 Flash, 1K, 9:16; primera sin referencia y siguientes con una base aprobada de continuidad | 0,126 |
| 7 clips | Grok Imagine Video 1.5 Lite, 5 s, 720p, 9:16, primer fotograma; USD 0,15 salida + 0,01 entrada por clip | 1,120 |
| Total adicional estimado | Sin nuevas voces ni guion | **1,246** |

Margen estimado: USD 0,054. No incluye futuros reintentos. No se recorta el guion ni se cambia estilo para entrar. Cada envío conserva validación de tarifa, reserva atómica y protección contra duplicados. Los resultados inciertos continúan comprometidos. El precio y la capacidad deben seguir disponibles al ejecutar.

## Controles en Short Studio

1. En `http://127.0.0.1:3000/shorts`, abrir la tarjeta existente **El ascensor del piso 13**.
2. Pulsar **Cotizar corrección completa · sin cobrar**. Debe mostrar máximo 2,2858, comprometido 0,9858 y pendiente 1,246 mientras no existan nuevos intentos. Esta consulta no genera ni reserva operaciones pagas.
3. Para la prueba real autorizada, cotizar y generar las bases S001 a S007 en orden. Revisar/aprobar cada plano único antes de usarlo como continuidad del siguiente. No aprobar collage ni texto incrustado.
4. Con todas aprobadas, usar **Animar planos aprobados y montar**. Se reutilizan guion, voz y cortes derivados del audio guardados. No usar **Regenerar solo guion** para esta corrección.

Los siete clips de origen son de cinco segundos; el montaje los adapta a las ventanas reales de parlamento, no a siete bloques fijos de cinco segundos. La adecuación visual y la sincronía final necesitan la prueba real posterior.

La interfaz muestra la revisión existente `editorial-timeline-v2`; la respuesta GET de `/api/proyectos/<slug>/editorial/cotizacion` añade `editorial-budget-grant-v1`. El servidor local sigue en 3000 sin un segundo listener. El worker usa la misma política central al reservar y su guardia de revisión de fuentes recarga antes de tomar otro trabajo.

## Verificación técnica

`pnpm typecheck` y pruebas focalizadas de presupuesto/fotograma. Casos cubiertos: identidad exacta y aislamiento, reserva incierta sin duplicar coste, igualdad en el límite, exceso de una fracción, saldo no renovable, cotización completa con continuidad, precio desconocido y eliminación del subtope unitario antiguo.

No se generaron imágenes, clips, voz ni MP4 en esta verificación. No se alteraron materiales ni versiones previas. La cotización usa precios reales; las regresiones usan datos controlados.
