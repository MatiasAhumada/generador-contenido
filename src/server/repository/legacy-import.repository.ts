import { getPrisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { LOGIN_BUCKET, LOGIN_WINDOW_MS } from "@/constants/access.constant";
import { activeSlot, trashSlot } from "@/server/domain/project-input";
import { asJsonObject } from "@/server/domain/json";
import { canonicalJson } from "@/server/domain/legacy-json";
import { checksum, foldUsername, type ImportFile, type ImportPlan } from "@/server/import/source";
import { stageBlob } from "@/server/storage/media";
import { assertProjectIdle } from "./job.repository";

type StudioPlan = ImportPlan["studios"][number];
type ProjectPlan = StudioPlan["projects"][number];
type PresetPlan = StudioPlan["presets"][number];
type Transaction = Prisma.TransactionClient;

const APPLY_TIMEOUT_MS = 120_000;

function importKey(source: string, entity: string) {
  return { source_entity: { source, entity } };
}

async function remember(database: Transaction, source: string, entity: string, fingerprint: string, targetId: string, revision = 0) {
  const value = { checksum: fingerprint, targetId, revision };
  await database.importRecord.upsert({
    where: importKey(source, entity), create: { source, entity, ...value }, update: { ...value, importedAt: new Date() },
  });
}

async function scopedArtifact(database: Transaction, studioId: string, file: ImportFile) {
  const row = await database.mediaArtifact.upsert({
    where: { studioId_checksum: { studioId, checksum: file.checksum } },
    create: { studioId, checksum: file.checksum, bytes: file.bytes },
    update: {},
  });
  if (row.bytes !== file.bytes) throw new Error("Un recurso existente tiene un tamaño incompatible.");
  return { path: file.path, artifactId: row.id };
}

function presetFingerprint(preset: PresetPlan) {
  return checksum(JSON.stringify({
    ...preset, data: canonicalJson(preset.data), files: preset.files.map((file) => [file.path, file.checksum]).sort(),
  }));
}

async function importPreset(database: Transaction, source: string, studioId: string, preset: PresetPlan, ownerId: number) {
  const entity = `preset:${ownerId}:${preset.publicId}`;
  const fingerprint = presetFingerprint(preset);
  const imported = await database.importRecord.findUnique({ where: importKey(source, entity) });
  const existing = await database.preset.findUnique({
    where: { studioId_publicId: { studioId, publicId: preset.publicId } },
    include: { files: { include: { artifact: true } } },
  });
  if (imported?.checksum === fingerprint && existing?.id === imported.targetId) return existing;
  if (existing) {
    if (existing.id !== imported?.targetId) throw new Error("Colisión con un estilo del destino.");
    const observed = presetFingerprint({
      publicId: existing.publicId, name: existing.name, type: preset.type, note: existing.note,
      data: asJsonObject(existing.data), thumbnail: existing.thumbnail, createdAt: existing.createdAt,
      updatedAt: existing.updatedAt, trashedAt: existing.trashedAt,
      files: existing.files.map(({ path, artifact }) => ({ path, source: "", bytes: artifact.bytes, checksum: artifact.checksum })),
    });
    if (observed !== imported.checksum || existing.type !== preset.type) throw new Error("Un estilo importado fue editado en Next.");
  } else if (imported) {
    throw new Error("Un estilo importado fue eliminado en Next.");
  }

  const { files, publicId, ...value } = preset;
  const row = await database.preset.upsert({
    where: { studioId_publicId: { studioId, publicId } },
    create: { studioId, publicId, ...value },
    update: value,
  });
  await database.presetArtifact.deleteMany({ where: { presetId: row.id } });
  const links = [];
  for (const file of files) links.push({ presetId: row.id, ...await scopedArtifact(database, studioId, file) });
  if (links.length) await database.presetArtifact.createMany({ data: links });
  await remember(database, source, entity, fingerprint, row.id);
  return row;
}

async function writeProjectGraph(database: Transaction, projectId: string, studioId: string, project: ProjectPlan) {
  const links = new Map<string, string>();
  for (const file of project.files) {
    const artifact = await scopedArtifact(database, studioId, file);
    links.set(artifact.path, artifact.artifactId);
  }
  await database.projectArtifact.createMany({
    data: Array.from(links, ([path, artifactId]) => ({ projectId, path, artifactId })),
  });
  await database.legacyJournal.createMany({ data: project.journals.map((entry) => ({ ...entry, projectId })) });

  for (const step of project.steps) {
    const state = await database.stepState.create({
      data: {
        projectId, key: step.key, params: step.params.json, paramsExact: step.params.exact, outputs: step.outputs,
        signature: step.signature, ownSignature: step.ownSignature, invalidated: step.invalidated, metadata: step.metadata,
      },
    });
    await database.stepUnit.createMany({ data: step.units.map((unit) => ({
      stepId: state.id, key: unit.key, signature: unit.signature,
      outputs: unit.output.json, outputsExact: unit.output.exact, generatedAt: unit.generatedAt,
    })) });
    for (const version of step.versions) {
      const row = await database.stepVersion.create({ data: {
        stepId: state.id, number: version.number, signature: version.signature, ownSignature: version.ownSignature,
        params: version.params.json, paramsExact: version.params.exact, outputs: version.outputs,
        summary: version.summary, createdAt: version.date,
      } });
      await database.stepVersionUnit.createMany({ data: version.units.map((unit) => ({
        versionId: row.id, key: unit.key, signature: unit.signature,
        outputs: unit.output.json, outputsExact: unit.output.exact, generatedAt: unit.generatedAt,
      })) });
      await database.versionArtifact.createMany({ data: version.filePaths.flatMap((path) => {
        const artifactId = links.get(path);
        if (!artifactId) return [];
        return [{ path, artifactId, versionId: row.id }];
      }) });
    }
    if (step.active) await database.stepState.update({ where: { id: state.id }, data: { activeNumber: step.active } });
  }
}

async function importProject(database: Transaction, source: string, studioId: string, ownerId: number, project: ProjectPlan, presetId?: string) {
  const entity = `project:${ownerId}:${project.publicId}:${project.createdAt.toISOString()}`;
  const imported = await database.importRecord.findUnique({ where: importKey(source, entity) });
  if (imported?.checksum === project.checksum) return false;
  let slot = activeSlot(project.publicId);
  if (project.trashKey) slot = trashSlot(project.trashKey);
  const owned = await database.project.findUnique({ where: { studioId_slot: { studioId, slot } } });
  if (owned && owned.id !== imported?.targetId) throw new Error("Colisión con un proyecto del destino.");

  const values = {
    studioId, publicId: project.publicId, slot, name: project.name, trashedAt: project.trashedAt, trashKey: project.trashKey,
    config: project.config, presetId: presetId ?? null, workshop: Boolean(project.config.taller_de_preset),
    createdAt: project.createdAt, updatedAt: project.updatedAt,
  };
  let targetId: string;
  if (imported) {
    const existing = await database.project.findFirst({ where: { id: imported.targetId, studioId } });
    if (!existing || existing.revision !== imported.revision) throw new Error("Un proyecto importado fue editado en Next.");
    await assertProjectIdle(database, existing.id);
    targetId = existing.id;
    await database.stepState.updateMany({ where: { projectId: targetId }, data: { activeNumber: null } });
    await database.stepState.deleteMany({ where: { projectId: targetId } });
    await database.projectArtifact.deleteMany({ where: { projectId: targetId } });
    await database.legacyJournal.deleteMany({ where: { projectId: targetId } });
    await database.project.update({ where: { id: targetId }, data: values });
  } else {
    const created = await database.project.create({ data: values });
    targetId = created.id;
  }
  await writeProjectGraph(database, targetId, studioId, project);
  await remember(database, source, entity, project.checksum, targetId);
  return true;
}

async function importAccount(database: Transaction, source: string, account: StudioPlan["owner"]) {
  const entity = `account:${account.id}`;
  const imported = await database.importRecord.findUnique({ where: importKey(source, entity) });
  const fingerprint = checksum(JSON.stringify(account));
  const current = await database.user.findUnique({ where: { id: account.id } });
  if (current && (!imported || foldUsername(current.username) !== foldUsername(account.username))) {
    throw new Error("Colisión con un usuario del destino.");
  }
  if (current && imported?.checksum !== fingerprint) {
    if (checksum(JSON.stringify({ ...account, username: current.username, displayName: current.displayName, email: current.email,
      passwordHash: current.passwordHash, role: current.role, isActive: current.isActive,
      failedAttempts: current.failedAttempts, lockedUntil: current.lockedUntil, lastLoginAt: current.lastLoginAt,
      createdAt: current.createdAt, updatedAt: current.updatedAt })) !== imported?.checksum) {
      throw new Error("Una cuenta importada fue editada en Next.");
    }
    await database.user.update({ where: { id: account.id }, data: account });
    await database.session.deleteMany({ where: { userId: account.id } });
  }
  if (!current) {
    if (imported) throw new Error("Una cuenta importada fue eliminada en Next.");
    await database.user.create({ data: account });
  }
  await remember(database, source, entity, fingerprint, String(account.id));
  return database.studio.upsert({ where: { ownerId: account.id }, create: { ownerId: account.id }, update: {} });
}

async function importPreferences(database: Transaction, source: string, studioId: string, plan: StudioPlan) {
  const settings = Object.fromEntries(Object.entries(plan.settings));
  if (Object.keys(settings).length) {
    const entity = `settings:${plan.owner.id}`;
    const fingerprint = checksum(canonicalJson(settings));
    const previous = await database.importRecord.findUnique({ where: importKey(source, entity) });
    if (previous?.checksum !== fingerprint) {
      const current = await database.setting.findUnique({ where: { studioId } });
      if (current && checksum(canonicalJson(asJsonObject(current.values))) !== previous?.checksum) {
        throw new Error("Los ajustes de destino no coinciden con la importación anterior.");
      }
      await database.setting.upsert({ where: { studioId }, create: { studioId, values: settings }, update: { values: settings } });
      await remember(database, source, entity, fingerprint, studioId);
    }
  }
  for (const recipe of plan.recipes) {
    const entity = `recipe:${plan.owner.id}:${recipe.publicId}`;
    const fingerprint = checksum(canonicalJson(recipe));
    const previous = await database.importRecord.findUnique({ where: importKey(source, entity) });
    if (previous?.checksum === fingerprint) continue;
    const existing = await database.recipe.findUnique({ where: { studioId_publicId: { studioId, publicId: recipe.publicId } } });
    if (existing) {
      const observed = { publicId: existing.publicId, tab: existing.tab, name: existing.name, primary: existing.primary, data: asJsonObject(existing.data) };
      if (checksum(canonicalJson(observed)) !== previous?.checksum) throw new Error("Una receta ya existe o fue editada en Next.");
    } else if (previous) {
      throw new Error("Una receta importada fue eliminada en Next.");
    }
    await database.recipe.upsert({ where: { studioId_publicId: { studioId, publicId: recipe.publicId } },
      create: { studioId, ...recipe }, update: recipe });
    await remember(database, source, entity, fingerprint, recipe.publicId);
  }
  for (const entry of plan.journals) {
    const entity = `studio-journal:${plan.owner.id}:${entry.kind}:${entry.position}`;
    const fingerprint = checksum(canonicalJson(entry.data));
    const previous = await database.importRecord.findUnique({ where: importKey(source, entity) });
    if (previous?.checksum === fingerprint) continue;
    const journal = await database.studioJournal.upsert({
      where: { studioId_kind_position: { studioId, kind: entry.kind, position: entry.position } },
      create: { studioId, ...entry }, update: { data: entry.data },
    });
    await remember(database, source, entity, fingerprint, journal.id);
  }
}

export async function detectTargetCollisions(plan: ImportPlan): Promise<{ item: string; code: string }[]> {
  const database = getPrisma();
  const issues: { item: string; code: string }[] = [];
  for (const input of plan.studios) {
    const ownerId = input.owner.id;
    const marker = await database.importRecord.findUnique({ where: importKey(plan.source, `account:${ownerId}`) });
    const owner = await database.user.findUnique({ where: { id: ownerId }, include: { studio: true } });
    const names = await database.$queryRaw<{ id: number }[]>`
      SELECT "id" FROM "User" WHERE lower("username" COLLATE "C") = lower(${input.owner.username} COLLATE "C")`;
    if ((owner && (!marker || foldUsername(owner.username) !== foldUsername(input.owner.username))) ||
        names.some((account) => account.id !== ownerId) || (marker && !owner)) {
      issues.push({ item: String(ownerId), code: "TARGET_ACCOUNT_COLLISION" });
      continue;
    }
    if (!owner?.studio) continue;
    const studioId = owner.studio.id;
    for (const project of input.projects) {
      const entity = `project:${ownerId}:${project.publicId}:${project.createdAt.toISOString()}`;
      const previous = await database.importRecord.findUnique({ where: importKey(plan.source, entity) });
      if (previous?.checksum === project.checksum) continue;
      let slot = activeSlot(project.publicId);
      if (project.trashKey) slot = trashSlot(project.trashKey);
      const taken = await database.project.findUnique({ where: { studioId_slot: { studioId, slot } } });
      if (taken && taken.id !== previous?.targetId) {
        issues.push({ item: project.folder, code: "TARGET_PROJECT_COLLISION" });
        continue;
      }
      if (previous) {
        const existing = await database.project.findFirst({ where: { id: previous.targetId, studioId } });
        if (!existing || existing.revision !== previous.revision) {
          issues.push({ item: project.folder, code: "TARGET_PROJECT_EDITED" });
        }
      }
    }
    for (const preset of input.presets) {
      const previous = await database.importRecord.findUnique({ where: importKey(plan.source, `preset:${ownerId}:${preset.publicId}`) });
      const existing = await database.preset.findUnique({ where: { studioId_publicId: { studioId, publicId: preset.publicId } } });
      if ((existing && existing.id !== previous?.targetId) || (previous && !existing)) {
        issues.push({ item: preset.publicId, code: "TARGET_PRESET_COLLISION" });
      }
    }
  }
  return issues;
}

export async function applyInventory(plan: ImportPlan) {
  for (const studio of plan.studios) {
    for (const owner of [...studio.projects, ...studio.presets]) {
      for (const file of owner.files) await stageBlob(file.source, file.checksum, file.bytes);
    }
  }
  return getPrisma().$transaction(async (database) => {
    await database.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext(${"legacy-import"}))`;
    let projects = 0;
    for (const item of [...plan.studios].sort((left, right) => left.owner.id - right.owner.id)) {
      const studio = await importAccount(database, plan.source, item.owner);
      await database.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${studio.id}, 0))`;
      const presets = new Map<string, string>();
      for (const preset of item.presets) {
        const row = await importPreset(database, plan.source, studio.id, preset, item.owner.id);
        presets.set(preset.publicId, row.id);
      }
      await importPreferences(database, plan.source, studio.id, item);
      for (const project of item.projects) {
        const style = String(project.config.estilo_light ?? "");
        projects += Number(await importProject(database, plan.source, studio.id, item.owner.id, project, presets.get(style)));
      }
    }

    const importedOwners = new Set(plan.studios.map((studio) => studio.owner.id));
    for (const { sourceId, ...event } of plan.access.events) {
      if (event.userId && !importedOwners.has(event.userId)) continue;
      const entity = `login-event:${sourceId}`;
      const fingerprint = checksum(JSON.stringify(event));
      const previous = await database.importRecord.findUnique({ where: importKey(plan.source, entity) });
      if (previous?.checksum === fingerprint) continue;
      if (previous) throw new Error("Un evento de acceso cambió en el origen.");
      const inserted = await database.loginEvent.create({ data: event });
      await remember(database, plan.source, entity, fingerprint, inserted.id);
    }
    const lock = plan.access.lock;
    if (lock?.lockedUntil && lock.lockedUntil > new Date()) {
      await database.loginLimit.upsert({
        where: { bucket: LOGIN_BUCKET },
        create: { bucket: LOGIN_BUCKET, ...lock, resetAt: new Date(Date.now() + LOGIN_WINDOW_MS) },
        update: {},
      });
    }
    await database.$queryRaw`SELECT setval('"User_id_seq"', GREATEST((SELECT max("id") FROM "User"), (SELECT last_value FROM "User_id_seq")))`;
    return { studios: plan.studios.length, projects, unchangedProjects: plan.studios.flatMap((studio) => studio.projects).length - projects };
  }, { timeout: APPLY_TIMEOUT_MS });
}
