# El QR del kiosco: contrato de Guion

Los trabajos `ec21fb88-51b3-4673-9ac0-d202ad91beb8` y `ff05403d-ece8-44d5-90d0-d83c4bb6f3fa` terminaron en Guion con `SHORT_DIRECTION_INVALID`. El reintento terminó el 10 de diciembre de 2026 a las 14:59:31 de Buenos Aires. Al consultar no había trabajos pendientes/en ejecución. No se canceló ni duplicó ninguno.

Los diagnósticos conservan `unrecognized_keys` en la raíz; no guardaron las claves ni el candidato completo. Codex se ejecuta con `--ephemeral` y el adaptador no conserva su respuesta cruda. Por eso no se presenta un payload histórico recuperado ni se afirma que no hubiera otra diferencia en él.

La desalineación del código sí está comprobada: el esquema enviado al proveedor extendía la respuesta con `voz_principal` obligatorio y nullable; tanto `automaticShortResponse` como `automaticShortResponseInput` eran estrictos y solo declaraban `guion` y `direccion`. Una respuesta que cumple el contrato enviado produce exactamente `unrecognized_keys`, ruta `[]`, clave `voz_principal`, al entrar en el normalizador. El cambio de selección automática de voz había introducido esa incompatibilidad.

Se centralizó el campo con `principalVoice`, estricto y limitado a `genero: mujer | varon | no_definido`, o null. Los lectores locales permiten su ausencia para históricos; `automaticShortProviderResponse` exige su presencia en nuevas respuestas. La etapa de Guion genera el JSON Schema desde ese contrato y persiste la metadata validada que devuelve el normalizador. No se habilitó passthrough global ni se relajaron cámara, ritmo, pertenencia de personajes o estructura.

El diagnóstico privado ahora incluye nombres de claves rechazadas solo si pertenecen a la lista conocida del contrato. Las demás se registran como `field`, con límites de cantidad. No se guardan valores, prompts, respuestas crudas ni secretos.

## Pruebas ejecutadas

`node --import tsx --test pruebas/shorts/automatic-response-contract.test.ts pruebas/shorts/automatic-direction.test.ts`: **15 aprobadas**. Incluyen reproducción estructural del rechazo antiguo, preservación de metadata al corregir cámara, históricos sin metadata y null, rechazo de campos arbitrarios raíz/anidados, género inválido, personaje inexistente y paso real `makeAutomaticScript` con director controlado. La prueba usa datos sintéticos, no el candidato histórico perdido.

`node --import tsx --test --test-name-pattern='formato de Codex' pruebas/shorts/cartoon-direction.test.ts`: **1 aprobada**. Verifica propiedades requeridas del contrato real enviado al proveedor. ESLint focalizado y typecheck también se ejecutaron.

## Retomar desde la misma tarjeta

El servidor web seguía escuchando en 3000. El supervisor `pnpm dev` recargó el worker entre trabajos: proceso `21796`, iniciado a las 15:01:17, después del último cambio de servidor de las 15:01:16. No fue necesario reiniciar manualmente web ni worker.

Recargar `/shorts`, abrir **El QR del kiosco** y usar **Regenerar solo guion** una vez. Después revisar el texto y la dirección antes de generar Voz. La selección manual George/Turbo y el tope acumulado USD 1 siguen vigentes. Esta corrección no generó audio, imágenes, clips o video, ni cambió la tarjeta real. La validación con Codex real queda para la prueba de Matías.
