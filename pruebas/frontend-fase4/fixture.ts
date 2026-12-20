import { setTimeout as delay } from "node:timers/promises";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import sharp from "sharp";
import { z } from "zod";
import { getPrisma } from "@/lib/prisma";
import { readDatabaseUrl } from "@/server/config/environment";
import { findProject, saveProjectFields } from "@/server/repository/project.repository";
import { createProject } from "@/server/services/project.service";
import { listPresets, savePreset } from "@/server/services/preset.service";
import { approveMoodboard, enqueueVisual, readVisual, saveVisual, uploadVisual } from "@/server/services/visual.service";
import { jobInfo } from "@/server/services/job.service";
import { ensureQaAccount } from "../fixtures/account";

const ACCOUNT = { username: "qa-style", displayName: "Estilos de prueba QA", password: "clave sintética estilos Nº4!" };
const WORKSHOP = "taller_documental_qa";
const GUIDE = "Documental de barrio con luz de mañana, colores cálidos y encuadres sencillos.";
const uploaded = z.object({ archivos: z.array(z.object({ url: z.string() })) });
const visualStyle = z.object({ referencias: z.array(z.string()) });
const moodboard = z.object({ aprobado: z.array(z.object({ eje: z.string() })), propuesto: z.array(z.object({ eje: z.string() })) });

export async function prepareStyles(): Promise<void> {
  const connection = new URL(readDatabaseUrl(process.env.DATABASE_URL));
  if (!["localhost", "127.0.0.1", "[::1]"].includes(connection.hostname) || !/^\/delta_frontend_qa(?:_[a-z0-9_]+)?$/.test(connection.pathname) || process.env.STUDIO_PROVIDER_MODE !== "fixture") throw new Error("Usá exclusivamente la base local de QA y los proveedores simulados.");
  const database = getPrisma();
  try {
    const studio = await ensureQaAccount(ACCOUNT);
    let project = await findProject(studio.id, WORKSHOP);
    if (!project) {
      await createProject(studio.id, { nombre: "Taller documental QA", material: "En el barrio, un grupo de vecinas comparte herramientas y aprende a reparar bicicletas.", config: { taller_de_preset: true } });
      project = await findProject(studio.id, WORKSHOP);
    }
    if (!project) throw new Error("No se pudo preparar el taller de QA.");
    if (!project.workshop) await saveProjectFields(database, project.id, { workshop: true });
    let references = visualStyle.parse(await readVisual(studio.id, WORKSHOP, "estilo", new URLSearchParams())).referencias;
    if (references.length < 3) {
      const form = new FormData();
      const colors = ["#c98a57", "#698b7a", "#8a7caa"];
      for (const [index, color] of colors.entries()) {
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400"><rect width="640" height="400" fill="${color}"/><circle cx="${180 + index * 95}" cy="180" r="100" fill="#f2eadd"/><path d="M40 400L280 180L500 400" fill="#383d48"/><text x="40" y="55" font-size="24" fill="#ffffff">Referencia de prueba ${index + 1}</text></svg>`;
        const bytes = await sharp(Buffer.from(svg)).png().toBuffer();
        form.append("archivos", new File([new Uint8Array(bytes)], `referencia-${index + 1}.png`, { type: "image/png" }));
      }
      const result = uploaded.parse(await uploadVisual(new Request("http://localhost/qa", { method: "POST", body: form }), studio.id, WORKSHOP, "estilo/referencias"));
      references = result.archivos.map((file) => file.url);
      await saveVisual(studio.id, WORKSHOP, "estilo/seleccion", { referencias: references, guia: GUIDE });
    }
    let board = moodboard.parse(await readVisual(studio.id, WORKSHOP, "moodboard", new URLSearchParams()));
    if (!board.aprobado.length && !board.propuesto.length) {
      const queued = z.object({ trabajo_id: z.string() }).parse(await enqueueVisual(studio.id, WORKSHOP, "moodboard", { ejes: ["cara", "objeto"] }, null));
      const deadline = Date.now() + 90_000;
      let completed = false;
      while (Date.now() < deadline) {
        const job = await jobInfo(studio.id, queued.trabajo_id);
        if (job.state === "succeeded") { completed = true; break; }
        if (["failed", "cancelled"].includes(job.state)) throw new Error(`El moodboard de QA terminó con estado ${job.state}.`);
        await delay(500);
      }
      if (!completed) throw new Error("El moodboard de QA requiere un worker activo.");
      board = moodboard.parse(await readVisual(studio.id, WORKSHOP, "moodboard", new URLSearchParams()));
    }
    if (board.propuesto.some((entry) => entry.eje === "cara")) await approveMoodboard(studio.id, WORKSHOP, { ejes: ["cara"] });
    const catalog = await listPresets(studio.id, true);
    const styles = Array.isArray(catalog.presets) ? catalog.presets : [];
    for (const marker of ["documental", "nombre-extenso"]) {
      if (styles.some((style) => style.origen.qa_seed === marker)) continue;
      let name = "Documental de barrio";
      if (marker === "nombre-extenso") name = `Estilo${"NarrativoSinSeparaciones".repeat(6)}`.slice(0, 120);
      const origin: Record<string, string> = { qa_seed: marker, idioma: "es", ritmo: "medio" };
      if (marker === "documental") origin.taller = WORKSHOP;
      await savePreset(studio.id, { tipo: "canal", nombre: name, nota: "Historias cercanas, herramientas compartidas y una voz cálida.", miniatura: references[0], datos: {
        guion: { idioma_salida: "es", instrucciones: "Narrá con ejemplos concretos y sin inventar datos." },
        estilo: { guia: GUIDE, referencias: references, calidad: "medium" }, voz: { voz_id: "voz-fixture", velocidad: "normal" }, origen: origin,
      } });
    }
    const finalCatalog = await listPresets(studio.id, true);
    const finalStyles = Array.isArray(finalCatalog.presets) ? finalCatalog.presets : [];
    const summary = { usuario: ACCOUNT.username, taller: WORKSHOP, estilos: finalStyles.map((style) => ({ id: style.id, nombre: style.nombre })) };
    const directory = resolve(".local", "frontend-qa", connection.pathname.slice(1));
    await mkdir(directory, { recursive: true });
    await writeFile(resolve(directory, "fase4-fixture.json"), JSON.stringify(summary, null, 2));
    console.log(JSON.stringify(summary));
  } finally { await database.$disconnect(); }
}
