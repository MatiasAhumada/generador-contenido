import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { lstatSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { z } from "zod";

const inventoryPath = "docs/animaciones.json";
const inventoryDigest = "61b09f48ae4c130c32e51b15c4d679361e25a09c5f6ae8a25dbda1bbe689c8a8";
const inventorySchema = z.record(z.string(), z.string().regex(/^[a-f0-9]{64}$/));

function digest(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function verifyInventory(bytes: Buffer): Record<string, string> {
  assert.equal(digest(bytes), inventoryDigest, "Cambió el inventario auditado");
  return inventorySchema.parse(JSON.parse(bytes.toString("utf8")));
}

function scan(root: string, directory = ""): Record<string, string> {
  const files: Record<string, string> = {};
  for (const name of readdirSync(join(root, directory))) {
    if (!directory && name.endsWith(".zip")) {
      continue;
    }
    const relative = directory + name;
    const path = join(root, relative);
    const stat = lstatSync(path);
    if (stat.isDirectory()) {
      Object.assign(files, scan(root, relative + "/"));
    } else {
      assert.ok(stat.isFile(), relative);
      files[relative] = digest(readFileSync(path));
    }
  }
  return files;
}

test("el inventario 2026-12-13.2 cubre nueve paquetes sin ZIP", () => {
  const files = verifyInventory(readFileSync(inventoryPath));
  const paths = Object.keys(files);
  assert.equal(paths.length, 680);
  assert.ok(paths.every((path) => !path.endsWith(".zip")));
  const styles = new Set(paths.map((path) => path.split("/")[0]));
  assert.equal(styles.size, 9);
  for (const style of styles) {
    for (const required of ["SKILL.md", "VERSION", "animaciones/GUIA.md", "animaciones/CREDITOS.md"]) {
      assert.ok(files[style + "/" + required]);
    }
  }
});

test("rechaza una huella alterada aunque el JSON siga siendo válido", () => {
  const altered = readFileSync(inventoryPath, "utf8").replace(/[a-f0-9]{64}/, "0".repeat(64));
  assert.throws(() => verifyInventory(Buffer.from(altered)), /Cambió el inventario/);
});

const source = process.env.DELTA_SKILLS_DIR;
if (source) {
  test("la copia local coincide archivo por archivo con la revisión auditada", () => {
    const expected = verifyInventory(readFileSync(inventoryPath));
    const actual = scan(source);
    for (const path of new Set([...Object.keys(expected), ...Object.keys(actual)])) {
      assert.equal(actual[path], expected[path], path);
    }
  });
}
