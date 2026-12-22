import assert from "node:assert/strict";
import { test } from "node:test";
import { assignedCharacters, castAssignments, castSchema, validateCastAssignments } from "@/schemas/cast.schema";
import { imageProvider, quoteReferenceImage } from "@/server/providers/reference-image";
import { assertCastProductionReady } from "@/server/services/cast.service";

test("elenco: dos IDs en un plano y uno en otro, sin duplicados ni identidades ajenas", () => {
  const reference = { checksum: "a".repeat(64), path: `referencias/${"a".repeat(64)}.webp`, estado: "pendiente" };
  const cast = castSchema.parse([{ id: "P_0000000000000001", nombre: "Ana", rol: "Técnica", referencia: reference }, { id: "P_0000000000000002", nombre: "Luis", rol: "Cliente", referencia: { ...reference, checksum: "b".repeat(64), path: `referencias/${"b".repeat(64)}.webp` } }]);
  const plan = castAssignments.parse([{ escena: "S001", personajes: cast.map((row) => row.id) }, { escena: "S002", personajes: [cast[1].id] }]);
  assert.equal(assignedCharacters(cast, plan[0].personajes).length, 2); assert.equal(assignedCharacters(cast, plan[1].personajes)[0].nombre, "Luis");
  assert.throws(() => validateCastAssignments(cast, [{ escena: "S001", personajes: [cast[0].id] }], ["S001"]));
  assert.throws(() => validateCastAssignments(cast, plan, ["S002", "S001"]));
  assert.throws(() => assignedCharacters(cast, ["P_9999999999999999"])); assert.throws(() => assignedCharacters(cast, [cast[0].id, cast[0].id]));
  assert.throws(() => assertCastProductionReady({ elenco: cast }), /Híbrido/); assert.doesNotThrow(() => assertCastProductionReady({})); assert.doesNotThrow(() => assertCastProductionReady({ elenco: cast, modo_visual: "hibrido" }));
  assert.throws(() => assertCastProductionReady({ elenco: cast, modo_visual: "hibrido" }, "ilustraciones"));
  assert.throws(() => assertCastProductionReady({ elenco: cast, modo_visual: "hibrido", referencia_visual: reference }));
});
test("cotización: cantidad real de imágenes, sin collage, estimación nula si el precio es incompleto", () => {
  const endpoint = { id: "test/model", endpoints: [{ provider_tag: "fixture", supported_parameters: { input_references: { min: 0, max: 2 }, resolution: { values: ["1K"] }, aspect_ratio: { values: ["9:16"] } }, pricing: [{ billable: "output_image", unit: "image", cost_usd: "0.018" }, { billable: "input_image", unit: "image", cost_usd: "0.008" }] }] };
  assert.equal(quoteReferenceImage(endpoint, "test/model", 2).quote?.totalUsd, "0.03400000");
  const tokens = structuredClone(endpoint);
  tokens.endpoints[0].pricing[0].unit = "token";
  assert.equal(quoteReferenceImage(tokens, "test/model", 0).quote?.totalUsd, null);
  assert.throws(() => imageProvider(tokens, "test/model", "9:16", "1K", null, 0, "fixture", "0.018"), { code: "QUOTE_CHANGED" });
  assert.throws(() => imageProvider(endpoint, "test/model", "9:16", "1K", null, 2, "fixture", "0.018"), { code: "QUOTE_CHANGED" });
  const missingInputPrice = structuredClone(endpoint); missingInputPrice.endpoints[0].pricing = [missingInputPrice.endpoints[0].pricing[0]];
  assert.equal(quoteReferenceImage(missingInputPrice, "test/model", 2).quote?.totalUsd, null);
  assert.equal(quoteReferenceImage({}, "test/model", 2).quote, undefined);
  endpoint.endpoints[0].supported_parameters.input_references.max = 1; assert.equal(quoteReferenceImage(endpoint, "test/model", 2).quote, undefined);
  assert.equal(quoteReferenceImage(endpoint, "test/model", 7).quote, undefined);
});
