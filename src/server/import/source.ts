import { createHash } from "node:crypto";
import { copyFile, lstat, mkdtemp, readFile, readdir, realpath, rm, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import { STEP_KEYS, type StepKey } from "@/constants/pipeline.constant";
import { asJsonObject, type JsonValue } from "@/server/domain/json";
import { canonicalJson, readSignedJson, restoreSnapshot, snapshot, type SignedObject } from "@/server/domain/legacy-json";
import { type SignedStep, pipelineSignatures } from "@/server/domain/pipeline";
import { presetIdSchema, positiveVersionSchema, slugSchema, trashKeySchema } from "@/server/domain/project-input";
import { normalizedMediaPath } from "@/server/domain/project-view";
import { presetTypeSchema } from "@/server/domain/preset";
import { settingsInput } from "@/server/domain/settings";
import { isLegacyPasswordHash } from "@/server/security/legacy-password";
import { hashFile, mediaType } from "@/server/storage/media";

const sourceFile = z.string().min(1);
const sourceId = z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/);
const timezoneOffset = z.string().regex(/^(?:Z|[+-](?:0\d|1[0-4]):[0-5]\d)$/);
const sourceSchema = z.strictObject({
  origen: sourceId,
  acceso: sourceFile,
  offsetLocal: timezoneOffset.default("Z"),
  estudios: z.array(z.strictObject({
    usuario: z.string().min(1),
    proyectos: sourceFile,
    ajustes: sourceFile.optional(),
    presets: sourceFile.optional(),
    bancoPresets: sourceFile.optional(),
    recetas: sourceFile.optional(),
    estadisticas: sourceFile.optional(),
    historial: z.array(sourceFile).default([]),
  })).min(1),
});
const sqliteUser = z.object({
  id: z.number().int().positive().max(2_147_483_647),
  username: z.string().min(1).max(150), display_name: z.string().nullable(), email: z.string().nullable(),
  password_hash: z.string().refine(isLegacyPasswordHash), role: z.enum(["user", "admin"]),
  is_active: z.union([z.literal(0), z.literal(1)]),
  failed_attempts: z.number().int().nonnegative(), locked_until: z.string().nullable(),
  last_login_at: z.string().nullable(), created_at: z.string(), updated_at: z.string(),
});
const sqliteEvent = z.object({
  id: z.number().int().positive(), user_id: z.number().nullable(), username: z.string().nullable(),
  user_agent: z.string().nullable(), ip: z.string().nullable(), success: z.union([z.literal(0), z.literal(1)]),
  reason: z.string().nullable(), at: z.string(),
});
const sqliteLock = z.object({ failed_attempts: z.number().int().nonnegative(), locked_until: z.string().nullable() });
const signedObjectShape = z.record(z.string(), z.unknown());
const maybeDate = z.string().nullish();
const signatureSchema = z.string().regex(/^[a-f0-9]{16}$/).nullish();
const manifestCount = z.number().int().nonnegative().max(2_147_483_647).nullish();
const encodedPaths = /\.(?:png|jpe?g|webp|gif|svg|wav|mp3|mp4|webm|srt|vtt|json|txt|ogg|flac|avif|m4a)$/i;
const sqliteDatePattern = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})?$/;
const dateHasOffset = /(?:Z|[+-]\d{2}:\d{2})$/;
const remoteManifest = "_r2.json";
const imageFile = /\.(?:png|jpe?g|webp|gif|svg|avif)$/i;

export interface ImportFile {
  path: string;
  source: string;
  checksum: string;
  bytes: bigint;
}

export function checksum(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function foldUsername(value: string): string {
  return value.replace(/[A-Z]/g, (letter) => letter.toLowerCase());
}

function resolveSource(base: string, value: string): string {
  if (isAbsolute(value)) return value;
  return resolve(base, value);
}

function knownError(error: unknown, code: string): boolean {
  return z.object({ code: z.literal(code) }).safeParse(error).success;
}

export function legacyDate(value: unknown, offset: string): Date {
  const raw = z.string().regex(sqliteDatePattern).parse(value).replace(" ", "T");
  let supported = raw;
  if (!dateHasOffset.test(raw)) supported += offset;
  const result = new Date(supported);
  if (!Number.isFinite(result.getTime())) throw new Error("Fecha inválida.");
  return result;
}

function optionalDate(value: unknown, offset: string): Date | null {
  const text = maybeDate.parse(value);
  return text ? legacyDate(text, offset) : null;
}

function record(value: unknown): SignedObject {
  return signedObjectShape.parse(value) as SignedObject;
}

function optionalRecord(value: unknown): SignedObject {
  return record(value ?? {});
}

async function requiredDocument(root: string, filename: string): Promise<SignedObject> {
  const located = await realpath(filename);
  const local = relative(root, located);
  if (local === ".." || local.startsWith(`..${sep}`) || isAbsolute(local)) throw new Error("Documento fuera de la copia.");
  return readSignedJson((await readFile(located, "utf8")).replace(/^\uFEFF/, ""));
}

async function optionalDocument(path?: string): Promise<SignedObject> {
  if (!path) return {};
  return requiredDocument(await realpath(dirname(path)), path);
}

async function optionalProjectDocument(root: string, name: string): Promise<SignedObject> {
  try {
    return await requiredDocument(root, join(root, name));
  } catch (error) {
    if (knownError(error, "ENOENT")) return {};
    throw error;
  }
}

function userRow(raw: unknown) {
  const user = sqliteUser.parse(raw);
  return {
    id: user.id, username: user.username, displayName: user.display_name, email: user.email,
    passwordHash: user.password_hash, role: user.role, isActive: Boolean(user.is_active),
    failedAttempts: user.failed_attempts, lockedUntil: optionalDate(user.locked_until, "Z"),
    lastLoginAt: optionalDate(user.last_login_at, "Z"), createdAt: legacyDate(user.created_at, "Z"), updatedAt: legacyDate(user.updated_at, "Z"),
  };
}

async function accessInventory(path: string) {
  if (!(await lstat(path)).isFile()) throw new Error("Se esperaba una copia SQLite regular.");
  try {
    const wal = await lstat(`${path}-wal`);
    if (wal.size) throw new Error("La copia SQLite tiene cambios pendientes en el WAL.");
  } catch (error) {
    if (!knownError(error, "ENOENT")) throw error;
  }
  const temporary = await mkdtemp(join(tmpdir(), "delta-access-import-"));
  const copy = join(temporary, "access.sqlite");
  let database: DatabaseSync | undefined;
  try {
    await copyFile(path, copy);
    database = new DatabaseSync(copy, { readOnly: true });
    const users = database.prepare("SELECT * FROM users ORDER BY id").all().map(userRow);
    const events = database.prepare("SELECT * FROM login_events ORDER BY id").all().map((record) => {
      const event = sqliteEvent.parse(record);
      return {
        sourceId: event.id, userId: event.user_id, username: event.username, agent: event.user_agent,
        ip: event.ip, success: Boolean(event.success), reason: event.reason ?? "legacy",
        createdAt: legacyDate(event.at, "Z"),
      };
    });
    const rawLock = database.prepare("SELECT failed_attempts, locked_until FROM bloqueo WHERE id = 1").get();
    let lock = null;
    if (rawLock) {
      const parsed = sqliteLock.parse(rawLock);
      lock = { failures: parsed.failed_attempts, lockedUntil: optionalDate(parsed.locked_until, "Z") };
    }
    return { users, events, lock };
  } finally {
    database?.close();
    for (const file of [copy, `${copy}-shm`, `${copy}-wal`]) await rm(file, { force: true });
    await rmdir(temporary);
  }
}

export interface InventoryReport {
  errors: { item: string; code: string }[];
  warnings: { item: string; code: string }[];
  missing: number;
  remote: number;
  statistics: number;
  invalid: number;
  collisions: number;
  currentUnits: number;
  staleUnits: number;
  signedCurrentSteps: number;
  staleSteps: number;
}

async function scanFiles(root: string, report: InventoryReport, item: string, directory = "", excludes: string[] = []): Promise<ImportFile[]> {
  const files: ImportFile[] = [];
  const entries = await readdir(join(root, directory), { withFileTypes: true });
  entries.sort((left, right) => left.name.localeCompare(right.name, "en"));
  for (const entry of entries) {
    let path = entry.name;
    if (directory) path = `${directory}/${entry.name}`;
    if (excludes.includes(path) || entry.name.startsWith(".") || /^(?:secretos|__pycache__|trabajo|_versiones)$/i.test(entry.name)) continue;
    if (entry.isSymbolicLink()) {
      report.invalid++;
      report.warnings.push({ item, code: "SYMLINK_IGNORED" });
      continue;
    }
    if (entry.isFile() && entry.name === remoteManifest) {
      const source = join(root, path);
      const located = await realpath(source);
      const manifest = await requiredDocument(root, located);
      report.remote += Object.keys(optionalRecord(manifest.objetos)).length;
      report.warnings.push({ item: `${item}/${path}`, code: "HISTORICAL_R2_MAP_IGNORED" });
      continue;
    }
    if (entry.isFile() && imageFile.test(entry.name)) {
      report.warnings.push({ item: `${item}/${path}`, code: "HISTORICAL_IMAGE_IGNORED" });
      continue;
    }
    if (entry.isDirectory()) {
      files.push(...await scanFiles(root, report, item, path));
      continue;
    }
    if (!entry.isFile() || mediaType(path) === "application/octet-stream") continue;
    const source = join(root, path);
    const located = await realpath(source);
    const local = relative(root, located);
    if (local === ".." || local.startsWith(`..${sep}`) || isAbsolute(local)) {
      report.invalid++;
      report.warnings.push({ item, code: "UNSAFE_FILE" });
      continue;
    }
    files.push({ path, source: located, ...await hashFile(located) });
  }
  return files;
}

function pathReferences(value: JsonValue, result: Set<string>): void {
  if (Array.isArray(value)) {
    for (const entry of value) pathReferences(entry, result);
    return;
  }
  if (value && Object.getPrototypeOf(value) === Object.prototype) {
    for (const entry of Object.values(asJsonObject(value))) pathReferences(entry, result);
    return;
  }
  const text = z.string().safeParse(value);
  if (!text.success || !encodedPaths.test(text.data) || /^[a-z][\w+.-]*:\/\//i.test(text.data)) return;
  const normalized = normalizedMediaPath(text.data);
  if (normalized.includes("\n")) return;
  result.add(normalized);
}

function mapReferences(values: JsonValue[], files: ImportFile[], report: InventoryReport, item: string): Set<string> {
  const raw = new Set<string>();
  const paths = new Set<string>();
  for (const value of values) pathReferences(value, raw);
  for (const path of raw) {
    if (path.split("/").includes("..") || path.startsWith("//") || /[\u0000-\u001f]/.test(path)) {
      report.invalid++;
      report.warnings.push({ item, code: "UNSAFE_REFERENCE" });
      continue;
    }
    let matches = files.filter((file) => file.path === path);
    if (!matches.length && path.includes("/")) {
      matches = files.filter((file) => path.endsWith(`/${file.path}`)).sort((left, right) => right.path.length - left.path.length).slice(0, 1);
    } else if (!matches.length) {
      matches = files.filter((file) => file.path.endsWith(`/${path}`));
    }
    if (matches.length === 1) {
      paths.add(matches[0].path);
    } else {
      report.missing += Number(!matches.length);
      report.invalid += Number(matches.length > 1);
      let code = "MISSING_REFERENCE";
      if (matches.length) code = "AMBIGUOUS_REFERENCE";
      report.warnings.push({ item, code });
    }
  }
  return paths;
}

function imageReferences(value: JsonValue): Set<string> {
  const paths = new Set<string>();
  pathReferences(value, paths);
  return new Set([...paths].filter((path) => imageFile.test(path)));
}

function importUnits(input: SignedObject, offset: string) {
  return Object.entries(input).map(([key, value]) => {
    const row = record(value);
    return { key, signature: signatureSchema.parse(row.firma) ?? null,
      generatedAt: optionalDate(row.fecha, offset), output: snapshot(optionalRecord(row.salidas)) };
  });
}

async function importSteps(root: string, state: SignedObject, offset: string, files: ImportFile[], report: InventoryReport, project: string) {
  const raw = optionalRecord(state.pasos);
  const steps = [];
  for (const key of STEP_KEYS) {
    const step = optionalRecord(raw[key]);
    const versions = [];
    const numbers = new Set<number>();
    const versionObjects = z.array(z.unknown()).parse(step.versiones ?? []);
    for (const value of versionObjects) {
      const version = record(value);
      const number = positiveVersionSchema.parse(version.n);
      if (numbers.has(number)) {
        report.collisions++;
        throw new Error("Número de versión duplicado.");
      }
      numbers.add(number);
      const item = `${project}/${key}/v${number}`;
      const count = manifestCount.parse(version.n_unidades);
      let manifest: SignedObject = {};
      if (Object.hasOwn(version, "unidades")) {
        manifest = record(version.unidades);
      } else if (count) {
        try {
          manifest = await requiredDocument(root, join(root, "pasos", key, "_versiones", `v${number}.json`));
        } catch {
          report.errors.push({ item, code: "MANIFEST_MISSING_OR_INVALID" });
          continue;
        }
      }
      if (Number.isInteger(count) && Object.keys(manifest).length !== count) {
        report.errors.push({ item, code: "MANIFEST_COUNT_MISMATCH" });
        continue;
      }
      const units = importUnits(manifest, offset);
      const params = snapshot(optionalRecord(version.params));
      const outputs = snapshot(optionalRecord(version.salidas)).json;
      const folder = `pasos/${key}/v${number}/`;
      const available = mapReferences([outputs, ...units.map((unit) => unit.output.json)], files, report, item);
      for (const file of files) if (file.path.startsWith(folder)) available.add(file.path);
      versions.push({
        number, signature: signatureSchema.parse(version.firma) ?? null, ownSignature: signatureSchema.parse(version.firma_propia) ?? null,
        params, outputs, summary: snapshot({ value: version.resumen ?? "" }).json.value ?? "",
        date: legacyDate(version.fecha, offset), units, filePaths: [...available].sort(),
      });
    }
    const active = positiveVersionSchema.nullish().parse(step.activa) ?? null;
    if (active && !versions.some((version) => version.number === active)) {
      report.errors.push({ item: `${project}/${key}`, code: "ACTIVE_VERSION_MISSING" });
    }
    const activeVersion = versions.find((version) => version.number === active);
    const units = importUnits(optionalRecord(step.unidades), offset);
    const invalidated = z.array(z.string()).parse(step.invalidadas ?? []);
    if (key === "assets") {
      for (const unit of units) {
        if (!imageReferences(unit.output.json).size || invalidated.includes(unit.key)) continue;
        invalidated.push(unit.key);
        report.warnings.push({ item: `${project}/assets/${unit.key}`, code: "IMAGE_REGENERATION_REQUIRED" });
      }
    }
    const outputs = snapshot(optionalRecord(step.salidas)).json;
    const params = snapshot(optionalRecord(step.params));
    const metadata = { ...step };
    for (const property of ["params", "salidas", "firma", "firma_propia", "versiones", "unidades", "activa", "invalidadas", "marca"]) delete metadata[property];
    mapReferences([outputs, params.json, ...units.map((unit) => unit.output.json)], files, report, `${project}/${key}`);
    steps.push({
      key, active, params, outputs,
      signature: signatureSchema.parse(step.firma) ?? activeVersion?.signature ?? null,
      ownSignature: signatureSchema.parse(step.firma_propia) ?? null,
      metadata: snapshot(metadata).json, units, versions,
      invalidated,
    });
  }
  return steps;
}

async function readJournal(path: string, kind: string, optional: boolean, containmentRoot: string) {
  let content: string;
  try {
    const located = await realpath(path);
    const local = relative(containmentRoot, located);
    if (local === ".." || local.startsWith(`..${sep}`) || isAbsolute(local)) throw new Error("Bitácora fuera de la copia.");
    content = (await readFile(located, "utf8")).replace(/^\uFEFF/, "");
  } catch (error) {
    if (optional && knownError(error, "ENOENT")) return [];
    throw error;
  }
  return content.split(/\r?\n/).filter((line) => line.trim()).map((line, position) => ({
    kind, position, data: snapshot(readSignedJson(line)).json,
  }));
}

async function readLegacyStatistics(path?: string) {
  if (!path) return [];
  const base = await realpath(dirname(path));
  const located = await realpath(path);
  const local = relative(base, located);
  if (local === ".." || local.startsWith(`..${sep}`) || isAbsolute(local)) throw new Error("Estadísticas fuera de la copia.");
  const document = record(JSON.parse((await readFile(located, "utf8")).replace(/^\uFEFF/, "")));
  const steps = optionalRecord(document.pasos);
  const entries = [];
  for (const [step, raw] of Object.entries(steps).sort(([left], [right]) => left.localeCompare(right, "en"))) {
    const rows = z.array(z.unknown()).max(5000).parse(raw);
    for (const row of rows) entries.push({ step, row: record(row) });
  }
  if (entries.length > 5000) throw new Error("El histórico estadístico supera el límite de importación.");
  return entries.map((entry, position) => ({ kind: "estadistica", position, data: snapshot({ paso: entry.step, registro: entry.row }).json }));
}

async function projectInventory(path: string, folder: string, trashed: boolean, offset: string, report: InventoryReport) {
  const root = await realpath(path);
  const config = await requiredDocument(root, join(root, "proyecto.json"));
  let originId = folder;
  let trashedAt: Date | null = null;
  let trashKey: string | null = null;
  if (trashed) {
    trashKey = trashKeySchema.parse(folder);
    const [stem, stamp] = trashKey.split(/__(?=\d{8}T\d{6})/);
    originId = stem;
    const fields = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})/.exec(stamp);
    if (!fields) throw new Error("Papelera con fecha inválida.");
    trashedAt = legacyDate(`${fields[1]}-${fields[2]}-${fields[3]}T${fields[4]}:${fields[5]}:${fields[6]}`, offset);
  }
  const publicId = slugSchema.parse(config.id ?? originId);
  const name = z.string().min(1).parse(config.nombre ?? publicId);
  const createdAt = legacyDate(config.creado, offset);
  const state = await optionalProjectDocument(root, "estado.json");
  const updatedAt = optionalDate(state.actualizado, offset) ?? optionalDate(config.actualizado, offset) ?? createdAt;
  const files = await scanFiles(root, report, folder, "", ["proyecto.json", "estado.json", "bitacora.jsonl", "coste.jsonl"]);
  const steps = await importSteps(root, state, offset, files, report, folder);
  const graph = new Map<StepKey, SignedStep>(steps.map((step) => [step.key, {
    params: restoreSnapshot(step.params.json, step.params.exact),
    active: step.active, signature: step.signature, ownSignature: step.ownSignature, invalidated: step.invalidated,
    units: new Map(step.units.map((unit) => [unit.key, { signature: unit.signature,
      outputs: restoreSnapshot(unit.output.json, unit.output.exact) }])),
  }]));
  const signatures = pipelineSignatures(graph);
  for (const step of steps) {
    if (!step.active) continue;
    if (signatures.status(step.key) === "listo") report.signedCurrentSteps++;
    else report.staleSteps++;
    const stale = new Set(signatures.staleUnits(step.key));
    for (const unit of step.units) {
      if (stale.has(unit.key)) report.staleUnits++;
      else if (unit.signature === signatures.unit(step.key, unit.key)) report.currentUnits++;
      else report.staleUnits++;
    }
  }
  const journals = [
    ...await readJournal(join(root, "bitacora.jsonl"), "bitacora", true, root),
    ...await readJournal(join(root, "coste.jsonl"), "coste", true, root),
  ];
  const digest = checksum(JSON.stringify({
    config: canonicalJson(config), steps, files: files.map((file) => [file.path, file.checksum]), journals, trashKey, updatedAt,
  }));
  return { publicId, folder, trashKey, trashedAt, name, config: snapshot(config).json, createdAt, updatedAt, files, steps, journals, checksum: digest };
}

async function projectsInventory(root: string, offset: string, report: InventoryReport) {
  const projectRoot = await realpath(root);
  const result: Awaited<ReturnType<typeof projectInventory>>[] = [];
  const seen = new Set<string>();
  for (const trashed of [false, true]) {
    let base = projectRoot;
    if (trashed) base = join(projectRoot, "_papelera");
    let entries;
    try {
      if (!(await lstat(base)).isDirectory()) throw new Error("Carpeta de papelera inválida.");
      entries = await readdir(base, { withFileTypes: true });
    } catch (error) {
      if (trashed && knownError(error, "ENOENT")) continue;
      throw error;
    }
    entries.sort((left, right) => left.name.localeCompare(right.name, "en"));
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name === "_papelera") continue;
      try {
        try {
          await lstat(join(base, entry.name, "proyecto.json"));
        } catch (error) {
          if (knownError(error, "ENOENT")) continue;
          throw error;
        }
        const project = await projectInventory(join(base, entry.name), entry.name, trashed, offset, report);
        const slot = project.trashKey ?? project.publicId;
        if (seen.has(slot)) {
          report.collisions++;
          report.errors.push({ item: entry.name, code: "PROJECT_ID_COLLISION" });
          continue;
        }
        seen.add(slot);
        result.push(project);
      } catch {
        report.errors.push({ item: entry.name, code: "INVALID_PROJECT" });
      }
    }
  }
  return result;
}

async function presetsInventory(presetsPath: string | undefined, bank: string | undefined, offset: string, report: InventoryReport) {
  const document = await optionalDocument(presetsPath);
  const presets = [];
  const seen = new Set<string>();
  for (const kind of ["presets", "papelera"]) {
    const values = z.array(z.unknown()).parse(document[kind] ?? []);
    for (const value of values) {
      const row = record(value);
      const publicId = presetIdSchema.parse(row.id);
      if (seen.has(publicId)) {
        report.collisions++;
        report.errors.push({ item: publicId, code: "PRESET_ID_COLLISION" });
        continue;
      }
      seen.add(publicId);
      const files: ImportFile[] = [];
      if (bank) {
        const directory = join(bank, publicId);
        try {
          if ((await lstat(directory)).isDirectory()) files.push(...await scanFiles(await realpath(directory), report, publicId));
        } catch (error) {
          if (!knownError(error, "ENOENT")) throw error;
        }
      }
      const data = snapshot(optionalRecord(row.datos)).json;
      const thumbnail = z.string().optional().parse(row.miniatura) ?? "";
      const map = mapReferences([data, thumbnail], files, report, publicId);
      const file = [...map].find((path) => normalizedMediaPath(thumbnail).endsWith(path));
      const createdAt = legacyDate(row.creado ?? row.actualizado, offset);
      const updatedAt = optionalDate(row.actualizado, offset) ?? createdAt;
      let trashedAt = null;
      if (kind === "papelera") trashedAt = optionalDate(row.apartado, offset) ?? updatedAt;
      presets.push({ publicId, type: presetTypeSchema.parse(row.tipo), name: z.string().min(1).parse(row.nombre),
        note: z.string().optional().parse(row.nota) ?? "", data, thumbnail: file ?? null, createdAt, updatedAt, trashedAt, files,
      });
    }
  }
  return presets;
}

export async function inventory(manifestPath: string) {
  const base = dirname(resolve(manifestPath));
  const manifest = sourceSchema.parse(JSON.parse(await readFile(manifestPath, "utf8").then((text) => text.replace(/^\uFEFF/, ""))));
  const report: InventoryReport = { errors: [], warnings: [], missing: 0, remote: 0, statistics: 0, invalid: 0, collisions: 0,
    currentUnits: 0, staleUnits: 0, signedCurrentSteps: 0, staleSteps: 0 };
  const access = await accessInventory(resolveSource(base, manifest.acceso));
  const studios = [];
  const mapped = new Set<string>();
  for (const item of manifest.estudios) {
    const key = foldUsername(item.usuario);
    if (mapped.has(key)) {
      report.collisions++;
      report.errors.push({ item: key, code: "DUPLICATE_STUDIO_MAPPING" });
      continue;
    }
    mapped.add(key);
    const owner = access.users.find((user) => foldUsername(user.username) === key);
    if (!owner) {
      report.errors.push({ item: key, code: "UNKNOWN_OWNER" });
      continue;
    }
    try {
      const locate = (path?: string) => path ? resolveSource(base, path) : undefined;
      const projects = await projectsInventory(resolveSource(base, item.proyectos), manifest.offsetLocal, report);
      const settings = settingsInput.parse(snapshot(await optionalDocument(locate(item.ajustes))).json);
      const presets = await presetsInventory(locate(item.presets), locate(item.bancoPresets), manifest.offsetLocal, report);
      const recipesDoc = snapshot(await optionalDocument(locate(item.recetas))).json;
      const defaults = asJsonObject(recipesDoc.por_defecto ?? {});
      const recipes = z.array(z.object({ id: presetIdSchema, pestana: z.string().min(1), nombre: z.string().min(1) }).loose())
        .parse(recipesDoc.recetas ?? []).map((recipe) => ({
          publicId: recipe.id, tab: recipe.pestana, name: recipe.nombre, data: asJsonObject(recipe), primary: defaults[recipe.pestana] === recipe.id,
        }));
      if (new Set(recipes.map((recipe) => recipe.publicId)).size !== recipes.length) {
        report.collisions++;
        report.errors.push({ item: key, code: "RECIPE_ID_COLLISION" });
      }
      const journals = [];
      for (const [position, name] of item.historial.entries()) {
        const file = resolveSource(base, name);
        journals.push(...await readJournal(file, `global:${position}`, false, await realpath(dirname(file))));
      }
      const statistics = await readLegacyStatistics(locate(item.estadisticas));
      report.statistics += statistics.length;
      journals.push(...statistics);
      studios.push({ owner, projects, settings, presets, recipes, journals });
    } catch {
      report.errors.push({ item: key, code: "INVALID_STUDIO_DATA" });
    }
  }
  for (const user of access.users) {
    if (!mapped.has(foldUsername(user.username))) report.warnings.push({ item: String(user.id), code: "UNMAPPED_ACCOUNT" });
  }
  return { source: manifest.origen, studios, access, report };
}

export type ImportPlan = Awaited<ReturnType<typeof inventory>>;
