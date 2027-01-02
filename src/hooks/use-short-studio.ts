"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ShortSummary } from "@/interfaces/short.interface";
import { STORY_SECONDS } from "@/constants/story.constant";
import type { VoiceChoice } from "@/types/composer.type";
import type { GenerationChoice } from "@/interfaces/connection.interface";
import { apiMessage, detailSchema, idPath, mutateApi, queuedSchema, readApi, type StudioDetail } from "@/components/studio/api";
import { createdShortSchema, shortListSchema } from "@/components/studio/shorts-api";
import { finishScenes } from "@/components/studio/automatic-scenes";
import { isActive } from "./use-job";

export function useShortStudio(initial: ShortSummary[], initialSelected?: string, initialNext: number | null = null) {
  const [shorts, setShorts] = useState(initial);
  const [selectedId, setSelectedId] = useState<string | undefined>(initialSelected ?? initial[0]?.id);
  const [detail, setDetail] = useState<StudioDetail>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [detailError, setDetailError] = useState("");
  const [loading, setLoading] = useState(Boolean(initialSelected ?? initial[0]?.id));
  const [revision, setRevision] = useState(0);
  const [progress, setProgress] = useState("");
  const [preparing, setPreparing] = useState(false);
  const pending = useRef<{ project: string; job: string; rates: string[] } | null>(null);
  const lock = useRef(false);
  const removedIds = useRef(new Set<string>());
  const [nextPage, setNextPage] = useState(initialNext);
  const [morePending, setMorePending] = useState(false);
  const paging = useRef(false);
  const hasPaged = useRef(false);
  const selected = shorts.find((short) => short.id === selectedId);
  const active = shorts.some((short) => isActive(short.trabajo ?? undefined));

  const reload = useCallback(async (signal?: AbortSignal) => {
    const response = await readApi("/api/shorts", shortListSchema, signal);
    if (!hasPaged.current) setNextPage(response.siguiente);
    setShorts((previous) => [...response.shorts, ...previous.filter((entry) => !response.shorts.some((current) => current.id === entry.id))].filter(entry=>!removedIds.current.has(entry.id)));
  }, []);

  useEffect(() => {
    if (!selectedId) return;
    const controller = new AbortController();
    void readApi(`/api/proyectos/${idPath(selectedId)}`, detailSchema, controller.signal)
      .then((response) => { if (!controller.signal.aborted) { setDetail(response); setDetailError(""); } })
      .catch((failure: unknown) => { if (!controller.signal.aborted) setDetailError(apiMessage(failure)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [selectedId, revision]);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    let pending = false;
    const timer = window.setInterval(() => {
      if (pending) return;
      pending = true;
      void reload(controller.signal).catch((failure: unknown) => {
        if (!controller.signal.aborted) setError(apiMessage(failure));
      }).finally(() => { pending = false; });
    }, 4000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [active, reload]);

  const reloadDetail = useCallback(() => {
    setDetail(undefined); setDetailError(""); setLoading(true); setRevision((value) => value + 1);
  }, []);

  function select(id: string) {
    setSelectedId(id); reloadDetail(); setError("");
    const address = new URL(window.location.href);
    address.searchParams.set("proyecto", id);
    window.history.replaceState(null, "", address);
  }


  async function enqueue(id: string, mountOnly = false, rates?: string[]) {
    let tanda = "video";
    let modo = "pendientes";
    if (mountOnly) { tanda = "montaje"; modo = "todo"; }
    const queued = await mutateApi("POST", `/api/proyectos/${idPath(id)}/generar`, queuedSchema,
      rates ? { pasos: ["revision_audio"], modo: "pendientes" } : { tanda, modo }, crypto.randomUUID());
    if (rates) {
      pending.current = { project: id, job: queued.trabajo_id, rates };
      setPreparing(true);
    }
    await reload();
  }

  async function create(idea: string, bases: 4 | 6, rates: string[], choice: GenerationChoice, voice: VoiceChoice) {
    if (lock.current || pending.current) return false;
    lock.current = true; setBusy(true); setError("");
    try {
      const created = await mutateApi("POST", "/api/shorts", createdShortSchema, { idea, duracion: STORY_SECONDS, estilo: "comic", premium: { bases }, flujo_idea_v2: true, voz: voice, ...choice });
      removedIds.current.delete(created.proyecto.id);
      select(created.proyecto.id);
      try {
        await enqueue(created.proyecto.id, false, rates);
      } catch (failure) {
        setError(apiMessage(failure));
        await reload();
      }
      return true;
    } catch (failure) { setError(apiMessage(failure)); return false; }
    finally { lock.current = false; setBusy(false); }
  }

  async function retry() {
    if (!selectedId || lock.current) return;
    lock.current = true; setBusy(true); setError("");
    try { await enqueue(selectedId, detail?.pasos.find(step => step.id === "assets")?.params.modo_visual === "automatico" ? false : Boolean(selected?.video.vista || selected?.video.vence || selected?.video.estado === "vencido")); }
    catch (failure) { setError(apiMessage(failure)); }
    finally { lock.current = false; setBusy(false); }
  }

  const refresh = useCallback(() => { void reload().then(reloadDetail).catch((failure: unknown) => setError(apiMessage(failure))); }, [reload, reloadDetail]);
  useEffect(() => {
    const task = pending.current;
    if (!task) return;
    const job = shorts.find(short => short.id === task.project)?.trabajo;
    if (!job || job.id !== task.job || isActive(job)) return;
    pending.current = null;
    if (job.estado_interno !== "succeeded") { setPreparing(false); return; }
    lock.current = true;
    void finishScenes(task.project, task.rates, setProgress)
      .then(setError)
      .catch(failure => setError(apiMessage(failure)))
      .finally(() => {
        lock.current = false;
        setPreparing(false);
        setProgress("");
        refresh();
      });
  }, [shorts, refresh]);

  async function more() {
    if (nextPage == null || paging.current) return;
    paging.current = true; setMorePending(true);
    hasPaged.current = true;
    try {
      const response = await readApi(`/api/shorts?pagina=${nextPage}`, shortListSchema);
      setShorts((previous) => [...previous, ...response.shorts.filter((entry) => !previous.some((current) => current.id === entry.id))].filter(entry=>!removedIds.current.has(entry.id)));
      setNextPage(response.siguiente);
    } catch (failure) { setError(apiMessage(failure)); }
    finally { paging.current = false; setMorePending(false); }
  }
  function remove(id:string) {
    removedIds.current.add(id); setShorts(previous=>previous.filter(short=>short.id!==id));
    if(selectedId===id){setSelectedId(undefined);setDetail(undefined);setDetailError("");setLoading(false);const address=new URL(window.location.href);address.searchParams.delete("proyecto");window.history.replaceState(null,"",address);}
  }
  return { progress, remove, shorts, selected, select, detail, detailError, reloadDetail, busy: busy || preparing, loading, error, create, retry, refresh, nextPage, morePending, more };
}
