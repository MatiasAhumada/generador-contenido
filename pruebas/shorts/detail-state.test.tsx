import assert from "node:assert/strict";
import { test } from "node:test";
import React, { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import axios, { AxiosError, type AxiosRequestConfig } from "axios";
import type { ShortSummary } from "@/interfaces/short.interface";

const short: ShortSummary = { id: "short-test", nombre: "Short de prueba", idea: "Historia de prueba", duracion: 30, estilo: "editorial", actualizado: "2026-12-02T12:00:00Z", video: { estado: "pendiente" },
  trabajo: { id: "failed-job", nombre: "pipeline", proyecto: "short-test", paso: "guion", estado: "Fallido", estado_interno: "failed", progreso: 0.26, progreso_estimado: 0.26, mensaje: "La respuesta no tiene el formato de guion esperado. Reintentá solo el guion.", inicio: 1, cancelar: false, requiere_revision: false, resultado: null, simulado: true } };
const detail = { proyecto: { id: short.id, nombre: short.nombre, creado: short.actualizado, actualizado: short.actualizado }, pasos: [], trabajos: [], video: short.video };

test("el modal deja el spinner al fallar, reintenta solo la carga y reabre el mismo short", async () => {
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const previousSelf = Object.getOwnPropertyDescriptor(globalThis, "self");
  const previousAct = Object.getOwnPropertyDescriptor(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  const adapter = axios.defaults.adapter;
  const requests: AxiosRequestConfig[] = [];
  let fail = true;
  axios.defaults.adapter = async (config) => {
    requests.push(config);
    if (fail) throw new AxiosError("network unavailable", "ERR_NETWORK");
    return { data: detail, status: 200, statusText: "OK", headers: {}, config };
  };
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", { value: true, configurable: true });
  Object.defineProperty(globalThis, "self", { value: globalThis, configurable: true });
  Object.defineProperty(globalThis, "window", { value: { location: { href: "http://studio.test/shorts" }, history: { replaceState: () => {} }, setInterval, clearInterval }, configurable: true });
  const { useShortStudio } = await import("@/hooks/use-short-studio");
  const { ShortDetailState } = await import("@/components/studio/short-detail-state");
  let state: ReturnType<typeof useShortStudio>;
  let renderer: ReactTestRenderer | undefined;
  function Harness() {
    state = useShortStudio([short], short.id);
    return <ShortDetailState loading={state.loading} error={state.detailError} hasDetail={Boolean(state.detail)} job={state.selected?.trabajo} retry={state.reloadDetail}><p>Detalle recuperado</p></ShortDetailState>;
  }
  try {
    await act(async () => { renderer = create(createElement(Harness)); });
    assert.equal(state!.loading, false);
    assert.ok(state!.detailError);
    let rendered = JSON.stringify(renderer?.toJSON());
    assert.ok(rendered.includes("No se pudo abrir este short")); assert.ok(rendered.includes("Reintentar carga"));
    assert.ok(rendered.includes("El short se detuvo en")); assert.ok(rendered.includes("guion esperado"));
    assert.ok(!rendered.includes("Abriendo tu short"));
    const retry = renderer!.root.findAllByType("button").find((button) => button.children.includes("Reintentar carga"));
    assert.ok(retry);
    fail = false;
    await act(async () => { retry.props.onClick(); });
    assert.equal(state!.loading, false); assert.equal(state!.detail?.proyecto.id, short.id);
    rendered = JSON.stringify(renderer?.toJSON());
    assert.ok(rendered.includes("Detalle recuperado")); assert.ok(!rendered.includes("No se pudo abrir este short"));
    const before = requests.length;
    await act(async () => { state!.select(short.id); });
    await act(async () => { state!.select(short.id); });
    assert.equal(requests.length, before + 2, "Reabrir el mismo ID inicia una consulta nueva cada vez.");
    assert.equal(state!.loading, false); assert.ok(state!.detail);
    assert.ok(requests.every((request) => request.method === "get" && request.url === `/api/proyectos/${short.id}`), "Reintentar la carga no encola ninguna generación.");
  } catch (error) {
    if (error instanceof AggregateError) throw error.errors[0];
    throw error;
  } finally {
    await act(async () => { renderer?.unmount(); });
    axios.defaults.adapter = adapter;
    if (previousWindow) Object.defineProperty(globalThis, "window", previousWindow); else Reflect.deleteProperty(globalThis, "window");
    if (previousSelf) Object.defineProperty(globalThis, "self", previousSelf); else Reflect.deleteProperty(globalThis, "self");
    if (previousAct) Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", previousAct); else Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  }
});
