import assert from "node:assert/strict";
import { test } from "node:test";
import React from "react";
import { act, create } from "react-test-renderer";
import { shortCover } from "@/server/domain/short-cover";
import { scopedKey, imageKeyBelongsToStudio } from "@/server/storage/r2";
import { codexFailure } from "@/server/providers/codex-failure";
import { jobDiagnostic } from "@/server/errors/job-diagnostic";
import { shortPlanResponseSchema, shortPlanSchema } from "@/schemas/short.schema";
import { fixtureShortPlan } from "@/server/domain/short";
import { ShortCover } from "@/components/studio/short-cover";

test("portada de escena activa y medios históricos solo si están vinculados al proyecto", () => {
  const files = [{ path: "pasos/assets/v1/B001.webp" }, { path: "pasos/assets/v2/B002.png" }];
  assert.equal(shortCover("short", { escenas: [{ imagen: "missing.webp" }, { imagen: files[1].path }, { imagen: files[0].path }] }, files), "/a/short/pasos/assets/v2/B002.png");
  assert.equal(shortCover("short", { escenas: [{ imagen: `C:/legacy/${files[0].path}` }] }, files), "/a/short/pasos/assets/v1/B001.webp");
  assert.equal(shortCover("short", { escenas: [{ imagen: "other.webp" }] }, files), null);
  assert.equal(shortCover("short", {}, files), null);
});

test("claves legibles estables, aislamiento de estudio, nombres repetidos e históricos", () => {
  const checksum = "a".repeat(64);
  const project = { id: "project-1", name: "Quedán cinco! / versión 2" };
  const key = scopedKey("studio-1", checksum, project);
  assert.match(key, /\/quedan-cinco-version-2-[a-f0-9]{12}\/images\//);
  assert.equal(scopedKey("studio-1", checksum, project), key);
  assert.notEqual(scopedKey("studio-1", checksum, { ...project, id: "project-2" }), key);
  assert.ok(imageKeyBelongsToStudio("studio-1", checksum, key));
  assert.ok(imageKeyBelongsToStudio("studio-1", checksum, scopedKey("studio-1", checksum)));
  assert.ok(!imageKeyBelongsToStudio("studio-2", checksum, key));
  assert.ok(!imageKeyBelongsToStudio("studio-1", "b".repeat(64), key));
  assert.ok(!imageKeyBelongsToStudio("studio-1", checksum, key.replace("/images/", "/../images/")));
  for (const name of ["🎬!!", "Á".repeat(800)]) assert.ok(imageKeyBelongsToStudio("studio-1", checksum, scopedKey("studio-1", checksum, { id: "x", name })));
});

test("rechazo de uri clasificado sin texto privado y esquema conservando enum y validación local", () => {
  const failure = codexFailure("", "Invalid schema: format 'uri' is not supported. private-synthetic-value", 1);
  assert.equal(failure.code, "CODEX_SCHEMA_REJECTED");
  const diagnostic = jobDiagnostic(failure, "fixture", "guion", "run");
  assert.equal(diagnostic.causes[1].code, "SCHEMA_URI_UNSUPPORTED");
  assert.ok(!JSON.stringify(diagnostic).includes("private-synthetic-value"));
  for (const [text, code] of [["usage limit", "CODEX_QUOTA"], ["unauthorized", "CODEX_LOGIN_REQUIRED"], ["model_not_found", "CODEX_MODEL_UNAVAILABLE"], ["unexpected argument", "CODEX_CONFIGURATION"], ["unknown failure", "CODEX_FAILED"]]) assert.equal(codexFailure("", text, 1).code, code);
  assert.ok(!JSON.stringify(shortPlanResponseSchema()).includes('"format":"uri"'));
  const plan = fixtureShortPlan("Fixture", { version: 1, duration: 30, style: "editorial" });
  assert.ok(!shortPlanSchema.safeParse({ ...plan, investigacion: { ...plan.investigacion, fuentes: [{ titulo: "test", url: "ftp://example.com/a", aporte: "test" }] } }).success);
  assert.ok(!shortPlanSchema.safeParse({ ...plan, bloques: plan.bloques.map((b) => ({ ...b, camara: "anything" })) }).success);
});

test("portada lazy y fallback al faltar imagen o al fallar la carga", async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true, React });
  let view: ReturnType<typeof create>;
  await act(async () => { view = create(<ShortCover src="/a/short/pasos/assets/v1/B001.webp" />); });
  const image = view!.root.findByType("img");
  assert.equal(image.props.loading, "lazy");
  await act(async () => image.props.onError());
  assert.equal(view!.root.findAllByType("img").length, 0);
  assert.equal(view!.root.findAllByProps({ "data-cover-fallback": true }).length, 1);
  await act(async () => view!.update(<ShortCover />));
  assert.equal(view!.root.findAllByProps({ "data-cover-fallback": true }).length, 1);
  await act(async () => view!.unmount());
});
