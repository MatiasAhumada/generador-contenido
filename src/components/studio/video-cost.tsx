"use client";

import { useEffect, useState } from "react";
import { PRODUCTION_COST_NOTE } from "@/constants/production-cost.constant";
import { Button } from "@/components/ui/button";
import { apiMessage, costSchema, idPath, readApi, usd, type StudioCost } from "./api";

export function ProductionTotal({ cost, simulated }: { cost: StudioCost; simulated: boolean }) {
  return <section aria-label="Costo final aproximado" className="rounded-xl border border-border bg-muted/50 p-4"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold">Costo final aproximado</h3><span className="text-lg font-semibold tabular-nums text-accent-foreground">{usd(simulated ? cost.total_simulado_usd : cost.total_usd)}</span></div><p className="mt-2 text-xs leading-relaxed text-muted-foreground">{simulated ? "Producción simulada, sin cargos reales." : PRODUCTION_COST_NOTE}</p></section>;
}

export function VideoCost({ projectId, simulated }: { projectId: string; simulated: boolean }) {
  const [cost, setCost] = useState<StudioCost>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void readApi(`/api/proyectos/${idPath(projectId)}/coste`, costSchema, controller.signal)
      .then((next) => { setCost(next); setError(""); })
      .catch((failure: unknown) => { if (!controller.signal.aborted) setError(apiMessage(failure)); });
    return () => controller.abort();
  }, [projectId, attempt]);
  if (cost) return <ProductionTotal cost={cost} simulated={simulated} />;
  return <div className="text-xs text-muted-foreground">{error ? <><p>{error}</p><Button variant="ghost" size="sm" onClick={() => setAttempt((current) => current + 1)}>Reintentar costo final</Button></> : <p role="status">Consultando costo final aproximado…</p>}</div>;
}
