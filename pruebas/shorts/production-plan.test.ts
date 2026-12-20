import assert from "node:assert/strict";
import { test } from "node:test";
import { compileProduction, readProduction } from "@/server/domain/production-plan";
import { fixtureAutomaticStory, fixtureProposal } from "@/server/pipeline/automatic-short";
import { productionProposal } from "@/schemas/production-plan.schema";
import { shortPlanResponseSchema } from "@/schemas/short.schema";

const idea = "Una ficción sobre un ascensor que pierde la memoria";
const proposal = () => ({ idea, ...fixtureProposal(fixtureAutomaticStory(idea)) });

test("v1 compone y narra una vez por escena en orden del servidor", () => {
  const raw = proposal();
  raw.produccion.recursos.reverse();
  const { blocks, scenes } = compileProduction(raw);
  assert.deepEqual(blocks, raw.guion.bloques);
  assert.deepEqual(scenes, raw.direccion.escenas);
  assert.ok(shortPlanResponseSchema(productionProposal).properties?.produccion);
});

test("rechaza versiones futuras, referencias inexistentes, duplicados y acciones externas", () => {
  const raw = proposal();
  const [first, ...rest] = raw.produccion.recursos;
  const reject = (produccion: unknown) => assert.throws(
    () => compileProduction({ ...raw, produccion }), { code: "SHORT_PLAN_INVALID" });
  reject({ ...raw.produccion, version: 2 });
  reject({ ...raw.produccion, limite: 999 });
  for (const resource of [
    { ...first, escena: "S999" }, rest[0], { ...first, accion: "shell" },
    { ...first, comando: "echo test" }, { ...first, ruta: ".env" },
  ]) reject({ ...raw.produccion, recursos: [resource, ...rest] });
});

test("solo la ausencia de producción habilita la lectura histórica", () => {
  const raw = proposal();
  const legacy = { short_plan: raw.guion, direccion_automatica: raw.direccion };
  const before = structuredClone(legacy);
  assert.equal(readProduction(legacy), null);
  assert.deepEqual(legacy, before);
  assert.throws(() => readProduction({ ...legacy, produccion: null }), { code: "SHORT_PLAN_INVALID" });
  assert.deepEqual(readProduction({ ...legacy, idea, produccion: raw.produccion, voz_principal: null })?.plan, raw);
});
