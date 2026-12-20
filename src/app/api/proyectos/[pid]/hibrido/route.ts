import { slugSchema } from "@/server/domain/project-input";
import { asJsonObject } from "@/server/domain/json";
import { studioRoute, notFound } from "@/server/http/route";
import { findProject } from "@/server/repository/project.repository";
import { hybridSpending } from "@/server/repository/hybrid.repository";
import { jsonResponse } from "@/utils/handlers/apiError.handler";

export function GET(request: Request, context: RouteContext<"/api/proyectos/[pid]/hibrido">) {
  return studioRoute(request, false, async (studio) => {
    const { pid } = await context.params;
    const project = await findProject(studio, slugSchema.parse(pid)) ?? notFound();
    const assets = asJsonObject(project.steps.find((step) => step.key === "assets")?.outputs ?? {});
    const prep = asJsonObject(asJsonObject(project.config).preparacion_visual ?? {});
    const rows = Array.isArray(prep.escenas) ? prep.escenas.map(asJsonObject) : [];
    return jsonResponse({ ...await hybridSpending(project.id), decisiones: assets.decisiones ?? [], preparacion: typeof prep.estado === "string" ? prep.estado : null,
      bloqueo: typeof prep.bloqueo === "string" ? prep.bloqueo : null,
      fotogramas: rows.filter(row => typeof row.imagen === "string").map(row => ({ escena: String(row.id), url: `/a/${encodeURIComponent(pid)}/${row.imagen}`, estado: String(row.estado_clip ?? "pendiente"), motivo: typeof row.motivo === "string" ? row.motivo : null })) });
  });
}
