import { randomBytes } from "node:crypto";
import { z } from "zod";
import type { Preset, Prisma } from "@/generated/prisma/client";
import { asJsonObject, type JsonObject, type JsonValue } from "@/server/domain/json";
import { ctaSchema, projectSlug, slugSchema } from "@/server/domain/project-input";
import { restoreSnapshot, snapshot } from "@/server/domain/legacy-json";
import { normalizedMediaPath } from "@/server/domain/project-view";
import { presetBlock, presetInputSchema, PRESET_CATALOG, validatePresetData } from "@/server/domain/preset";
import { conflict, notFound } from "@/server/http/route";
import { copyPreset, findProjectMedia, presetWithWeight, presetsForStudio, removePreset,
  savePresetFields, storePreset, studioPreset, studioWorkshops } from "@/server/repository/preset.repository";
import { findProjectStep, findWorkshop, moveProjectToTrash, saveStepFields, touchProject } from "@/server/repository/project.repository";
import { writeStudio } from "@/server/repository/studio.repository";
import { assertProjectIdle } from "@/server/repository/job.repository";
import { duplicateProject } from "@/server/services/project.service";
import { mediaKey } from "@/server/storage/media";

type PresetWithFiles = Preset & { files: { path: string }[] };
const textSchema = z.string();
const mediaReference = /^\/a\/([^/]+)\/(.+)$/;
const nullableText = z.string().max(20_000).optional();
const legacyAbsolute = /^(?:[A-Za-z]:[/\\]|[/\\])/;
const rhythms = {
  muy_lento: { min_s: 6, max_s: 9, min_s_rotulos: 7.5, hueco_minimo: 1.4 },
  lento: { min_s: 4, max_s: 7.5, min_s_rotulos: 6, hueco_minimo: 1.2 },
  medio: { min_s: 2.5, max_s: 6, min_s_rotulos: 5, hueco_minimo: 1 },
  rapido: { min_s: 1.5, max_s: 5, min_s_rotulos: 4, hueco_minimo: 0.7 },
  muy_rapido: { min_s: 1, max_s: 4, min_s_rotulos: 3, hueco_minimo: 0.5 },
} as const;
const rhythmSchema = z.enum(["muy_lento", "lento", "medio", "rapido", "muy_rapido"]);

function presetUrl(publicId: string, path: string) {
  return `/api/presets-canal/${encodeURIComponent(publicId)}/fichero/${path.split("/").map(encodeURIComponent).join("/")}`;
}

function expose(value: unknown, preset: PresetWithFiles): JsonValue {
  if (Array.isArray(value)) return value.map((entry) => expose(entry, preset));
  const text = textSchema.safeParse(value);
  if (text.success) {
    const normalized = normalizedMediaPath(text.data);
    const match = preset.files.find((file) => file.path === normalized || normalized.endsWith(`/${file.path}`));
    if (match) return presetUrl(preset.publicId, match.path);
    return legacyAbsolute.test(text.data) ? "" : text.data;
  }
  if (value && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(asJsonObject(value)).map(([key, entry]) => [key, expose(entry, preset)]));
  }
  return z.json().parse(value);
}

function view(preset: PresetWithFiles) {
  const data = asJsonObject(expose(preset.data, preset));
  const origin = presetBlock(data.origen);
  let thumbnail = "";
  if (preset.thumbnail) thumbnail = `/api/presets-canal/${preset.publicId}/miniatura`;
  return {
    id: preset.publicId, tipo: preset.type, nombre: preset.name, nota: preset.note,
    datos: data, miniatura: thumbnail,
    creado: preset.createdAt, actualizado: preset.updatedAt, apartado: preset.trashedAt,
    origen: origin, idioma: origin.idioma ?? presetBlock(data.guion).idioma_salida ?? "",
    voz: presetBlock(data.voz), vinetas: [],
  };
}

export async function listPresets(studioId: string, light = false) {
  const rows = await presetsForStudio(studioId);
  const active = rows.filter((row) => !row.trashedAt);
  const trash = rows.filter((row) => row.trashedAt).map(view);
  if (light) {
    const styles = active.filter((row) => row.type === "canal").map(view);
    const assigned = new Set(rows.map((row) => presetBlock(presetBlock(row.data).origen).taller));
    const available = await studioWorkshops(studioId);
    return { presets: styles, papelera: trash.filter((row) => row.tipo === "canal"), ritmos: Object.keys(rhythms),
      talleres_sueltos: available.filter((row) => !assigned.has(row.publicId)).map((row) => ({
        id: row.publicId, nombre: row.name, actualizado: row.updatedAt,
      })),
    };
  }
  return {
    presets: Object.fromEntries(PRESET_CATALOG.map((type) => [type.id, active.filter((row) => row.type === type.id).map(view)])),
    tipos: PRESET_CATALOG, papelera: trash,
  };
}

async function collectReference(
  database: Prisma.TransactionClient, studioId: string, value: string,
  attachments: Map<string, string>, previous: Map<string, string>,
): Promise<string> {
  if (!value) return value;
  const supplied = mediaReference.exec(value);
  if (supplied) {
    let pid: string;
    let key: string | null;
    try {
      pid = decodeURIComponent(supplied[1]);
      key = mediaKey(supplied[2].split("/").map(decodeURIComponent));
    } catch {
      notFound();
    }
    if (!key) notFound();
    const file = await findProjectMedia(studioId, pid, key, database);
    if (!file) notFound();
    const target = `referencias/${file.artifact.checksum}/${key.split("/").at(-1)}`;
    attachments.set(target, file.artifactId);
    return target;
  }
  const normalized = normalizedMediaPath(value);
  const samePreset = [...previous].find(([path]) => normalized === path || normalized.endsWith(`/${path}`));
  if (samePreset) {
    attachments.set(samePreset[0], samePreset[1]);
    return samePreset[0];
  }
  notFound();
}

export async function savePreset(studioId: string, raw: unknown) {
  const input = presetInputSchema.parse(raw);
  return writeStudio(studioId, async (database) => {
    const previous = new Map<string, string>();
    let previousThumbnail: string | null = null;
    if (input.id) {
      const existing = await studioPreset(database, studioId, input.id);
      if (!existing) notFound();
      for (const file of existing.files) previous.set(file.path, file.artifactId);
      previousThumbnail = existing.thumbnail;
    }
    const publicId = input.id ?? `p${randomBytes(7).toString("hex")}`;
    const data = validatePresetData(input.tipo, input.datos);
    const attachments = new Map<string, string>();
    let style = presetBlock(data.estilo);
    if (input.tipo === "estilo") style = data;
    const refs = z.array(z.string()).optional().parse(style.referencias) ?? [];
    if (refs.length) {
      const references: string[] = [];
      for (const file of refs) references.push(await collectReference(database, studioId, file, attachments, previous));
      style.referencias = references;
      if (input.tipo === "canal") data.estilo = style;
    }
    let thumbnail: string | null = null;
    if (input.miniatura) thumbnail = await collectReference(database, studioId, input.miniatura, attachments, previous);
    else if (!Object.hasOwn(input, "miniatura") && previousThumbnail) {
      thumbnail = await collectReference(database, studioId, previousThumbnail, attachments, previous);
    }
    const values = { type: input.tipo, name: input.nombre, note: input.nota ?? "", data, thumbnail };
    const files = Array.from(attachments, ([path, artifactId]) => ({ path, artifactId }));
    return { preset: view(await storePreset(database, studioId, publicId, values, files)) };
  });
}

export async function revisePreset(studioId: string, publicId: string, input: JsonObject, light = false) {
  const patch = z.object({ nombre: z.string().trim().min(1).max(120).optional(), nota: z.string().max(2000).optional(),
    idioma: nullableText, instrucciones: nullableText, voz: z.record(z.string(), z.json()).optional(),
    ritmo: rhythmSchema.optional(), cta: ctaSchema.optional(),
  }).parse(input);
  return writeStudio(studioId, async (database) => {
    const row = await studioPreset(database, studioId, publicId);
    if (!row || (light && row.type !== "canal")) notFound();
    const data = asJsonObject(row.data);
    if (light) {
      const origin = presetBlock(data.origen);
      const brief: JsonObject = {};
      const guion: JsonObject = {};
      const assets: JsonObject = {};
      const voz: JsonObject = {};
      if (Object.hasOwn(patch, "instrucciones")) brief.instrucciones = patch.instrucciones ?? "";
      if (patch.cta) guion.cta = patch.cta;
      if (patch.ritmo) {
        const { hueco_minimo, ...timing } = rhythms[patch.ritmo];
        Object.assign(assets, timing);
        voz.hueco_minimo = hueco_minimo;
        origin.ritmo = patch.ritmo;
      }
      if (patch.voz) {
        const selected = validatePresetData("voz", patch.voz);
        for (const [key, value] of Object.entries(selected)) {
          if (value !== null && value !== "") voz[key] = value;
        }
        if (voz.voz_id) origin.voz_id = voz.voz_id;
      }
      if (patch.idioma) {
        brief.idioma_salida = patch.idioma;
        voz.idioma = patch.idioma;
        origin.idioma = patch.idioma;
      }
      const combinedScript = { ...presetBlock(data.guion), ...brief, ...guion };
      if (patch.idioma) delete combinedScript.idiomas_salida;
      data.guion = combinedScript;
      data.estilo = { ...presetBlock(data.estilo), ...assets };
      data.voz = { ...presetBlock(data.voz), ...voz };
      data.origen = origin;
      const key = slugSchema.safeParse(origin.taller);
      if (key.success) {
        const workshop = await findWorkshop(database, studioId, key.data);
        if (workshop) {
          const changes = { brief, guion, assets, voz };
          let touched = false;
          for (const [step, params] of Object.entries(changes)) {
            if (!Object.keys(params).length) continue;
            const saved = await findProjectStep(database, workshop.id, step);
            if (!saved) continue;
            if (!touched) await assertProjectIdle(database, workshop.id);
            const value = snapshot({ ...restoreSnapshot(asJsonObject(saved.params), saved.paramsExact), ...params });
            await saveStepFields(database, saved.id, { params: value.json, paramsExact: value.exact });
            touched = true;
          }
          if (touched) await touchProject(database, workshop.id);
        }
      }
    }
    const updated = await savePresetFields(database, row.id, { name: patch.nombre, note: patch.nota, data });
    return { preset: view({ ...updated, files: row.files }) };
  });
}

export async function transitionPreset(studioId: string, publicId: string, action: "trash" | "restore" | "inspect" | "delete", confirm = false) {
  return writeStudio(studioId, async (database) => {
    const preset = await presetWithWeight(database, studioId, publicId, action !== "trash");
    if (!preset) notFound();
    const bytes = Number(preset.files.reduce((total, file) => total + file.artifact.bytes, 0n));
    const weight = { ficheros: preset.files.length, bytes, megas: Math.round(bytes / 104857.6) / 10 };
    if (action === "inspect") return { ...view(preset), ...weight };
    if (action === "delete") {
      if (!confirm) conflict("El borrado requiere confirmar=true.");
      await removePreset(database, preset.id);
      return { borrado: publicId, ...weight };
    }
    let trashedAt: Date | null = null;
    if (action === "trash") trashedAt = new Date();
    const updated = view({ ...await savePresetFields(database, preset.id, { trashedAt }), files: preset.files });
    if (action === "trash") return { apartado: publicId, preset: updated };
    return { restaurado: publicId, preset: updated };
  });
}

export async function duplicatePreset(studioId: string, publicId: string, name?: string) {
  return writeStudio(studioId, async (database) => {
    const source = await studioPreset(database, studioId, publicId, true);
    if (!source) notFound();
    const title = name ?? `Copia ${source.name}`;
    const data = asJsonObject(source.data);
    const origin = presetBlock(data.origen);
    const workshop = slugSchema.safeParse(origin.taller);
    if (workshop.success) {
      const copied = await duplicateProject(studioId, workshop.data, `taller ${title}`.slice(0, 60), undefined, true, database);
      origin.taller = copied.proyecto.id;
    }
    data.origen = origin;
    const copy = await copyPreset(database, {
      studioId, publicId: projectSlug(title).slice(0, 100) + "_" + randomBytes(5).toString("hex"),
      type: source.type, name: title, note: source.note, thumbnail: source.thumbnail, data,
    }, source.files);
    return { preset: view(copy), copia_de: publicId };
  });
}

export async function trashLightPreset(studioId: string, publicId: string) {
  return writeStudio(studioId, async (database) => {
    const preset = await studioPreset(database, studioId, publicId, true);
    if (!preset) notFound();
    const updated = await savePresetFields(database, preset.id, { trashedAt: new Date() });
    const key = slugSchema.safeParse(presetBlock(presetBlock(preset.data).origen).taller);
    let workshop = "";
    if (key.success) {
      const moved = await moveProjectToTrash(studioId, key.data, database, true);
      if (moved) workshop = moved.publicId;
    }
    return { apartado: publicId, preset: view({ ...updated, files: preset.files }), taller: workshop };
  });
}
