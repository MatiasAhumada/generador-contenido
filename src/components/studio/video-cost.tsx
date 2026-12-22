"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { apiMessage, costSchema, idPath, readApi, usd, type StudioCost } from "./api";

export function ProductionTotal({ cost, simulated }: { cost: StudioCost; simulated: boolean }) {
  const budget = cost.presupuesto;
  const lines = [
    ["Estimado de operaciones", budget.estimated],
    ["Confirmado por OpenRouter", simulated ? "0" : budget.actual],
    ["Reservado", budget.reserved],
    ["Voz", budget.voice],
    ["Reintentos de clips", budget.retries],
    ["Comisiones incluidas", budget.fees],
    ["Saldo del video", cost.disponible_usd],
    ["Saldo diario del estudio (UTC)", budget.dailyAvailable],
  ];
  return <section aria-label="Costo del video" className="min-w-0 self-start rounded-xl border border-border bg-muted/50 p-4">
    <h3 className="text-sm font-semibold">{simulated ? "Costo simulado" : "Costo comprometido"}</h3>
    <p className="text-lg font-semibold tabular-nums">{usd(budget.committed)}</p>
    <dl className="mt-3 space-y-2 text-sm">
      {lines.map(([label, value]) => <div key={label} className="flex flex-wrap justify-between gap-x-3">
        <dt className="text-muted-foreground">{label}</dt><dd className="tabular-nums">{usd(value ?? "0")}</dd>
      </div>)}
    </dl>
    {budget.pending && <p role="status">Hay una reserva pendiente. Conciliá el cargo antes de volver a comprar.</p>}
    <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
      {simulated ? "Simulación sin cargos reales. " : "Los importes sin comprobante siguen estimados. "}
      El total incluye las reservas. Codex consume cuota del plan por separado.
    </p>
  </section>;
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
  return <div className="text-xs text-muted-foreground">{error ? <><p>{error}</p><Button variant="ghost" size="sm" onClick={() => setAttempt((current) => current + 1)}>Volver a consultar costos</Button></> : <p role="status">Consultando costos y reservas…</p>}</div>;
}
