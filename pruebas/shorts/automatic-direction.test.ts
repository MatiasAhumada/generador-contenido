import { fixtureProposal } from "@/server/pipeline/automatic-short";
import assert from "node:assert/strict";
import { test } from "node:test";
import { automaticShortResponse, cartoonDirection } from "@/schemas/automatic-short.schema";
import { fixtureAutomaticStory } from "@/server/pipeline/automatic-short";
import { normalizeAutomaticDirection } from "@/server/pipeline/automatic-direction";

const idea = "Dos clientes reservaron el mismo turno en una barbería";

test("una dirección válida se conserva sin ajustes", () => {
  const source = fixtureAutomaticStory(idea);
  const result = normalizeAutomaticDirection(source);
  assert.deepEqual(result.response, source);
  assert.deepEqual(result.adjustments, []);
});

test("normaliza tiempos locales y cámara contradictoria sin cambiar guion, elenco ni límites", () => {
  const source = fixtureAutomaticStory(idea);
  const changed = structuredClone(source);
  for (const scene of changed.direccion.escenas) {
    scene.direccion.ritmo = { anticipacion_s: 1.6, accion_s: .3, reaccion_s: .4, cierre_s: .5 };
  }
  const camera = changed.direccion.escenas[1].direccion.camara;
  camera.movimiento = "fija";
  camera.intensidad = .12;
  camera.inicio_s = 4.8;
  camera.fin_s = 1;
  changed.direccion.escenas[2].direccion.camara.foco = "P999";
  changed.direccion.escenas[3].direccion.camara = { ...camera, movimiento: "panear", foco: "P002", intensidad: .1, inicio_s: .5, fin_s: 2.5 };
  assert.equal(automaticShortResponse.safeParse(changed).success, false);
  const result = normalizeAutomaticDirection(changed);
  assert.equal(automaticShortResponse.safeParse(result.response).success, true);
  assert.deepEqual(result.response.guion, source.guion);
  assert.deepEqual(result.response.direccion.personajes, source.direccion.personajes);
  assert.equal(result.response.direccion.escenas.length, source.direccion.escenas.length);
  assert.equal(result.response.direccion.escenas[1].direccion.camara.fin_s, 5);
  assert.equal(result.response.direccion.escenas[1].direccion.camara.intensidad, 0);
  assert.equal(result.response.direccion.escenas[2].direccion.camara.foco, "elenco");
  assert.equal(result.response.direccion.escenas[3].direccion.camara.movimiento, "fija");
  assert.equal(result.adjustments.length, 7);
  for (const scene of result.response.direccion.escenas) {
    const beat = scene.direccion.ritmo;
    assert.ok(beat.anticipacion_s < beat.accion_s && beat.accion_s < beat.reaccion_s && beat.reaccion_s < beat.cierre_s);
    assert.ok(beat.cierre_s <= 5);
  }
});

test("no inventa personajes ni utilería faltantes", () => {
  const source = fixtureAutomaticStory(idea);
  const impossible = structuredClone(source);
  impossible.direccion.escenas[0].elenco = [];
  impossible.direccion.escenas[0].direccion.utileria = "ninguna";
  assert.throws(() => normalizeAutomaticDirection(impossible), { code: "SHORT_DIRECTION_INVALID" });
  const incomplete = structuredClone(source) as { direccion: { escenas: { direccion?: unknown }[] } };
  delete incomplete.direccion.escenas[0].direccion;
  assert.throws(() => normalizeAutomaticDirection(incomplete), { code: "SHORT_DIRECTION_INVALID" });
});

import { jobDiagnostic, publicJobFailure } from "@/server/errors/job-diagnostic";
import { makeAutomaticScript } from "@/server/pipeline/automatic-short";
import type { StageContext } from "@/server/pipeline/context";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
function detailScene() {
 const source=fixtureAutomaticStory("Misterio de un ascensor");const scene=source.direccion.escenas[1];
 scene.elenco=[];scene.direccion.utileria="pantalla";scene.cambio="se_mueve";scene.estado_antes="Pantalla encendida";scene.estado_despues=scene.estado_antes;
 scene.direccion.camara.plano="detalle";scene.direccion.camara.foco="P999";
 return source;
}
test("detalle sin elenco con movimiento conserva historia y corrige foco ausente",()=>{
 const source=detailScene();const result=normalizeAutomaticDirection(source);
 assert.deepEqual(result.response.guion,source.guion);assert.equal(result.response.direccion.escenas[1].direccion.camara.foco,"objeto");
 assert.equal(result.response.direccion.escenas[1].estado_antes,source.direccion.escenas[1].estado_antes);
});
test("errores no reparables indican escena, ruta y regla sin contenido",()=>{
 const source=detailScene();source.direccion.escenas[1].direccion.utileria="ninguna";
 let failure:unknown;try{normalizeAutomaticDirection(source);}catch(error){failure=error;}
 const diagnostic=jobDiagnostic(failure,"00000000-0000-4000-8000-000000000000","guion","run");
 assert.equal(diagnostic.category,"validation");assert.match(publicJobFailure(failure,"guion","run").message,/S002.*utileria.*VISUAL_SUBJECT_MISSING/);
 assert.ok(JSON.stringify(diagnostic).includes("VISUAL_SUBJECT_MISSING"));assert.ok(!JSON.stringify(diagnostic).includes(source.guion.bloques[0].texto));
});
test("la etapa real de Guion usa el normalizador con proveedor controlado y guarda guion intacto",async()=>{
 const source=detailScene();source.direccion.escenas[0].elenco[0].personaje="p1";const previous=process.env.STUDIO_MEDIA_ROOT;process.env.STUDIO_MEDIA_ROOT=await mkdtemp(join(tmpdir(),"delta-direction-test-"));
 const context={project:{config:{shorts:{duration:30}},steps:[{key:"ingesta",params:{texto:"Una historia ficticia de un ascensor"}}]},claim:{studioId:"test"},payload:{providerMode:"live",adjustment:{model:"test",effort:"medium"}},signal:new AbortController().signal} as unknown as StageContext;
 let calls=0;try{const result=await makeAutomaticScript(context,async()=>{calls++;return fixtureProposal(source);});assert.equal(calls,1);assert.equal(cartoonDirection.parse(result.outputs.direccion_automatica).escenas[0].elenco[0].personaje,"P001");assert.deepEqual(result.outputs.short_plan,source.guion);assert.ok(result.files.some(file=>file.name==="guion.json"));}finally{if(previous===undefined)delete process.env.STUDIO_MEDIA_ROOT;else process.env.STUDIO_MEDIA_ROOT=previous;}
});

test("S001 con ID canónico no declarado falla sin inferir otro actor por posición",()=>{
 const source=fixtureAutomaticStory(idea);source.direccion.escenas[0].elenco[0].personaje="P008";
 let failure:unknown;try{normalizeAutomaticDirection(source);}catch(error){failure=error;}
 const diagnostic=jobDiagnostic(failure,"00000000-0000-4000-8000-000000000000","guion","run");
 assert.match(publicJobFailure(failure,"guion","run").message,/S001.*elenco.0.personaje.*CHARACTER_NOT_DEFINED/);
 const issue=diagnostic.causes.flatMap(c=>c.issues).find(i=>"rule" in i&&i.rule==="CHARACTER_NOT_DEFINED");
 assert.deepEqual(issue&&"declaredIds" in issue?issue.declaredIds:null,["P001","P002","P003"]);
 assert.equal(source.direccion.escenas[0].elenco[0].personaje,"P008");
});
test("alias léxicos y nombre exacto único se recuperan sin inventar ni borrar personajes",()=>{
 const source=fixtureAutomaticStory(idea);const original=structuredClone(source);
 source.direccion.escenas[0].elenco[0].personaje="p1";
 source.direccion.escenas[0].direccion.camara.foco=" p001 ";
 source.direccion.escenas[1].elenco[0].personaje="Barbero";
 const normalized=normalizeAutomaticDirection(source);
 assert.equal(normalized.response.direccion.escenas[0].elenco[0].personaje,"P001");
 assert.equal(normalized.response.direccion.escenas[0].direccion.camara.foco,"P001");
 assert.equal(normalized.response.direccion.escenas[1].elenco[0].personaje,"P001");
 assert.deepEqual(normalized.response.guion,original.guion);assert.deepEqual(normalized.response.direccion.personajes,original.direccion.personajes);
 assert.equal(normalized.response.direccion.escenas[0].elenco.length,original.direccion.escenas[0].elenco.length);
});
test("un nombre compartido es ambiguo y un nombre aproximado nunca se adivina",()=>{
 const source=fixtureAutomaticStory(idea);source.direccion.personajes[0].nombre="Vecina";source.direccion.personajes[1].nombre="Vecina";source.direccion.escenas[0].elenco[0].personaje="Vecina";
 assert.throws(()=>normalizeAutomaticDirection(source),/CHARACTER_ALIAS_AMBIGUOUS/);
 source.direccion.escenas[0].elenco[0].personaje="Vecinita";
 assert.throws(()=>normalizeAutomaticDirection(source),{code:"SHORT_DIRECTION_INVALID"});
});
test("la etapa de Guion conserva versiones al rechazar referencia inexistente con proveedor controlado",async()=>{
 const source=fixtureAutomaticStory(idea);source.direccion.escenas[0].elenco[0].personaje="P008";let calls=0;
 const project={config:{shorts:{duration:30}},steps:[{key:"ingesta",params:{texto:"Historia ficticia"}},{key:"guion",outputs:{previous:"intacto"}}]};
 const before=structuredClone(project);const context={project,claim:{studioId:"test"},payload:{providerMode:"live",adjustment:{model:"test",effort:"medium"}},signal:new AbortController().signal} as unknown as StageContext;
 await assert.rejects(makeAutomaticScript(context,async()=>{calls++;return fixtureProposal(source);}),{code:"SHORT_DIRECTION_INVALID"});assert.equal(calls,1);assert.deepEqual(project,before);
});

test("la forma abreviada de ID no gana si también nombra inequívocamente a otro actor",()=>{
 const source=fixtureAutomaticStory(idea);source.direccion.personajes[1].nombre="p1";source.direccion.escenas[0].elenco[0].personaje="p1";
 assert.throws(()=>normalizeAutomaticDirection(source),/CHARACTER_ALIAS_AMBIGUOUS/);
});
