import { z } from "zod";
import { ApiError } from "@/server/errors/api-error";
import { notFound } from "@/server/http/route";
import { getActiveExport } from "@/server/repository/export.repository";
import { exportId } from "@/server/storage/exports";
import { streamFile } from "@/server/storage/media";
import { findProject, getVersions } from "@/server/repository/project.repository";
import { asJsonObject } from "@/server/domain/json";

export async function exportResponse(request: Request, studioId: string, project: string, id: string) {
  const download = z.enum(["false", "true", "0", "1"]).optional().parse(new URL(request.url).searchParams.get("descargar") ?? undefined);
  const entry = await getActiveExport(studioId, project, id, true);
  if (entry.state === "missing") notFound();
  if (entry.state === "expired" || !entry.file) throw new ApiError(410, "EXPORT_EXPIRED", "La descarga venció. Volvé a montar el video.");
  const name = download === "true" || download === "1" ? `${project}.mp4` : undefined;
  return streamFile(request, entry.file, "video/mp4", { etag: `"${entry.row.checksum}"`, modified: entry.row.createdAt, download: name });
}

export async function exportView(studioId: string, project: string, id: unknown, resolucion: unknown) {
  const parsed = exportId.safeParse(id);
  if (!parsed.success) return null;
  const entry = await getActiveExport(studioId, project, parsed.data, false);
  if (entry.state !== "ready") return { estado: "vencido" };
  const url = `/api/proyectos/${encodeURIComponent(project)}/exportacion/${parsed.data}`;
  return { estado: "disponible", vista: url, descarga: `${url}?descargar=true`, resolucion, vence: entry.row.expiresAt.toISOString() };
}

export async function exportHistory(studio: string, pid: string) {
  const project = await findProject(studio, pid) ?? notFound();
  const step = project.steps.find((entry) => entry.key === "render");
  const versions = await getVersions(project.id, "render", true);
  return { versiones: await Promise.all(versions.map(async (version) => {
    let video: Awaited<ReturnType<typeof exportView>> = null;
    if ("outputs" in version) {
      const output = asJsonObject(version.outputs);
      video = await exportView(studio, pid, output.exportacion, output.resolucion);
    }
    return { n: version.number, activa: step?.activeNumber === version.number, fecha: version.createdAt.toISOString(), video: video ?? { estado: "vencido" } };
  })) };
}
