import { localAdapters } from "@/server/domain/local-animation";
import { animationStyles } from "@/constants/animation.constant";
import assert from "node:assert/strict";
import { test } from "node:test";
import { compileNarration, compileProduction, readProduction, productionTarget, requirePremiumProduction } from "@/server/domain/production-plan";
import { fixtureAutomaticStory, fixtureProposal } from "@/server/pipeline/automatic-short";
import { productionProposal } from "@/schemas/production-plan.schema";
import { shortPlanResponseSchema } from "@/schemas/short.schema";

const idea = "Una ficción sobre un ascensor que pierde la memoria";
const target = productionTarget({ shorts: { duration: 30 } });
const proposal = () => ({ idea, ...fixtureProposal(fixtureAutomaticStory(idea)) });

test("v2 compone y narra una vez por escena en orden del servidor", () => {
  const raw = proposal();
  raw.produccion.recursos.reverse();
  const { blocks, scenes } = compileProduction(raw, target);
  assert.deepEqual(blocks, raw.guion.bloques);
  assert.deepEqual(scenes, raw.direccion.escenas);
  requirePremiumProduction({ idea, produccion: raw.produccion, short_plan: raw.guion,
    direccion_automatica: raw.direccion, voz_principal: null }, { shorts: { duration: 30 } });
  assert.ok(shortPlanResponseSchema(productionProposal).properties?.produccion);
});

test("rechaza versiones futuras, referencias inexistentes, duplicados y acciones externas", () => {
  const raw = proposal();
  const [first, ...rest] = raw.produccion.recursos;
  const reject = (produccion: unknown) => assert.throws(
    () => compileProduction({ ...raw, produccion }, target), { code: "SHORT_PLAN_INVALID" });
  reject({ ...raw.produccion, version: 3 });
  reject({ ...raw.produccion, limite: 999 });
  for (const resource of [
    { ...first, escena: "S999" }, rest[0], { ...first, accion: "shell" },
    { ...first, comando: "echo test" }, { ...first, ruta: ".env" },
  ]) reject({ ...raw.produccion, recursos: [resource, ...rest] });
});

test("distingue ausencia de plan y corrupción", () => {
  const raw = proposal();
  const legacy = { short_plan: raw.guion, direccion_automatica: raw.direccion };
  const before = structuredClone(legacy);
  assert.equal(readProduction(legacy), null);
  assert.deepEqual(legacy, before);
  assert.throws(() => readProduction({ ...legacy, produccion: null }), { code: "SHORT_PLAN_INVALID" });
  assert.deepEqual(readProduction({ ...legacy, idea, produccion: raw.produccion, voz_principal: null })?.plan, raw);
});

test("preserva v1 premium sin habilitar acciones", () => {
  const raw = proposal();
  const { genero, criterios_revision, recursos } = raw.produccion;
  const produccion = { version: 1, genero, criterios_revision, recursos };
  const outputs = { idea, short_plan: raw.guion, direccion_automatica: raw.direccion, voz_principal: null, produccion };
  const stored = readProduction(JSON.parse(JSON.stringify(outputs)));
  assert.deepEqual(stored, { plan: { ...raw, produccion }, modalidad: "premium", historico: true });
  assert.throws(() => compileProduction(stored?.plan, target));
  assert.throws(() => requirePremiumProduction(outputs, { shorts: { duration: 30 } }));
});

test("rechaza recursos no declarados, rutas, código y capacidades incompatibles", () => {
  const raw = proposal();
  for (const changes of [
    { genero: "../archivo" }, { genero: "C:\\secret" }, { genero: "https://example.org" },
    { criterios_revision: ["eval(1)"] }, { capacidades: { visual: "local", voz: "openrouter" } },
    { estilo: "comic" }, { duracion_s: 45 }, { modalidad: "local" },
  ]) assert.throws(() => compileProduction({ ...raw, produccion: { ...raw.produccion, ...changes } }, target));
  assert.throws(() => compileProduction({ ...raw, guion: { ...raw.guion, comando: "shell" } }, target));
});

test("los nueve estilos admiten planificación local y bloquean ejecución y escalada", () => {
  assert.equal(Object.keys(localAdapters).length, 9);
  assert.equal(productionTarget({}).modalidad, "local");
  for (const style of animationStyles) {
    const config = { shorts: { modalidad: "local", style } };
    const local = productionTarget(config);

    const { produccion, ...story } = fixtureProposal(fixtureAutomaticStory(idea), local);
    const raw = { idea, produccion, ...story };
    for (const duracion_s of [54, 55, 59, 60]) {
      assert.equal(productionProposal.safeParse({ ...story, produccion: { ...produccion, duracion_s } }).success,
        duracion_s >= 55 && duracion_s <= 59);
    }
    assert.equal(compileNarration(raw, local).blocks.length, story.guion.bloques.length);
    assert.throws(() => compileProduction(raw, local));
    assert.throws(() => compileProduction(proposal(), local));
    assert.throws(() => compileProduction(raw, target));
    const adapter = localAdapters[style];
    assert.equal(adapter.style, style);
    assert.equal(adapter.sandbox.executable, "/opt/delta/bin/" + style);
    assert.equal(adapter.sandbox.network, "none");
    assert.deepEqual(adapter.sandbox.environment, {});
    assert.ok(adapter.sandbox.timeoutMs > 0 && adapter.sandbox.memoryMiB > 0);
    assert.throws(() => requirePremiumProduction({ idea, produccion, short_plan: raw.guion,
      direccion_automatica: raw.direccion, voz_principal: null }, config));
  }
});
