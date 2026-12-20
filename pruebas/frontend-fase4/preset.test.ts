import assert from "node:assert/strict";
import { test } from "node:test";
import { presetParams } from "@/server/domain/preset";
import { imageOptions } from "@/server/domain/visual";

test("un estilo de canal entrega referencias y guía utilizables por el generador", () => {
  const references = ["referencias/uno.webp", "referencias/dos.webp", "referencias/tres.webp"];
  const parameters = presetParams("canal", { guion: { instrucciones: "Un relato cercano", idioma_salida: "es-AR" }, estilo: { referencias: references, guia: "Luz natural y colores cálidos", calidad: "medium" } });
  const visual = imageOptions(parameters.assets ?? {});
  assert.deepEqual(visual.referencias, references);
  assert.equal(visual.guia, "Luz natural y colores cálidos");
  assert.equal(visual.calidad, "medium");
  assert.equal(parameters.brief?.idioma_salida, "es-AR");
});
