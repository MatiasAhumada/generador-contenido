"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ConnectionAction, ConnectionSetup, GenerationChoice } from "@/interfaces/connection.interface";
import { connectionSetupSchema, generationChoiceSchema } from "@/schemas/connection.schema";
import { apiMessage, mutateApi, readApi } from "@/components/studio/api";

function savedChoice() {
  try { return generationChoiceSchema.safeParse(JSON.parse(localStorage.getItem("delta-short-model") ?? "null")).data; }
  catch { return undefined; }
}

function validChoice(setup: ConnectionSetup, preferred?: GenerationChoice | null): GenerationChoice | null {
  const models = setup.codex.modelos;
  const model = models.find((entry) => entry.model === preferred?.modelo) ?? models.find((entry) => entry.isDefault) ?? models[0];
  if (!model) return null;
  let effort = model.defaultReasoningEffort;
  if (preferred && model.supportedReasoningEfforts.some((entry) => entry.reasoningEffort === preferred.esfuerzo)) effort = preferred.esfuerzo;
  return { modelo: model.model, esfuerzo: effort };
}

export function useShortSetup() {
  const [setup, setSetup] = useState<ConnectionSetup>();
  const [choice, setChoice] = useState<GenerationChoice | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const revision = useRef(0);
  const lock = useRef(false);
  const loginWindow = useRef<Window | null>(null);
  const accept = useCallback((next: ConnectionSetup) => {
    setSetup(next); setLoading(false);
    setChoice((previous) => validChoice(next, previous ?? savedChoice()));
    if (!next.codex.login && loginWindow.current) { loginWindow.current.close(); loginWindow.current = null; window.focus(); }
  }, []);
  const refresh = useCallback((signal?: AbortSignal) => {
    const current = ++revision.current;
    return readApi("/api/shorts/setup", connectionSetupSchema, signal).then((next) => {
      if (current === revision.current && !signal?.aborted) { accept(next); setError(""); }
    }).catch((failure: unknown) => {
      if (current === revision.current && !signal?.aborted) { setError(apiMessage(failure)); setLoading(false); }
    });
  }, [accept]);
  useEffect(() => {
    const controller = new AbortController();
    void refresh(controller.signal);
    const focused = () => { if (!lock.current) void refresh(controller.signal); };
    window.addEventListener("focus", focused);
    return () => { controller.abort(); window.removeEventListener("focus", focused); loginWindow.current?.close(); };
  }, [refresh]);
  const pending = Boolean(setup?.codex.login);
  useEffect(() => {
    if (!pending) return;
    const controller = new AbortController();
    let checking = false;
    const timer = window.setInterval(() => {
      if (checking || lock.current) return;
      checking = true;
      void refresh(controller.signal).finally(() => { checking = false; });
    }, 2500);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [pending, refresh]);

  async function act(action: ConnectionAction) {
    if (lock.current) return false;
    lock.current = true; revision.current++; setBusy(true); setError("");
    if (action.accion === "conectar" && !setup?.simulado && !setup?.codex.conectado) {
      if (!loginWindow.current || loginWindow.current.closed) {
        loginWindow.current = window.open("about:blank", "delta-codex-login", "popup,width=560,height=760");
        if (loginWindow.current) loginWindow.current.opener = null;
      }
    }
    try {
      const next = await mutateApi("POST", "/api/shorts/setup", connectionSetupSchema, action);
      if (action.accion === "conectar" && next.codex.login?.url && loginWindow.current) loginWindow.current.location.replace(next.codex.login.url);
      accept(next); return true;
    }
    catch (failure) { loginWindow.current?.close(); loginWindow.current = null; setError(apiMessage(failure)); return false; }
    finally { lock.current = false; setBusy(false); }
  }
  function choose(next: GenerationChoice) {
    if (!setup) return;
    const valid = validChoice(setup, next);
    setChoice(valid);
    try { localStorage.setItem("delta-short-model", JSON.stringify(valid)); } catch {}
  }
  const ready = Boolean(setup?.listo && choice && !loading && !busy && !error);
  return { ready, setup, loading, busy, error, choice, choose, refresh, act };
}
