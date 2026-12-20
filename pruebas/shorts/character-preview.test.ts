import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import sharp from "sharp";
import { characterPose, characterSvg } from "@/lib/character-scene";
import { characterDirection, defaultCharacterDirection } from "@/schemas/character-preview.schema";
import { visualCard } from "@/schemas/visual-reference.schema";
import { analyzeVisualBytes } from "@/server/providers/reference-analysis";
import { renderCharacterPreview } from "@/server/pipeline/character-preview";

test("personaje local: ficha sintética, entrada/frenada/pose y cámara separadas; MP4 de cinco segundos", { timeout: 120_000 }, async () => {
  const directory = await mkdtemp(join(tmpdir(), "delta-character-test-"));
  try {
    const source = visualCard.parse({ version: 1, principal: "Silueta de una persona ficticia", rasgos: "Silueta simple", vestuario: "Camisa azul", entorno: "Local crema", paleta: ["#3d5be8", "#f5eddf"], estilo: "Ilustración vectorial", iluminacion: "Suave", mantener: ["Camisa azul", "Silueta"] });
    const direction = characterDirection.parse(defaultCharacterDirection);
    const reference = await sharp(Buffer.from(characterSvg(source, { ...direction, camara: { desplazamiento: 0, acercamiento: 1 } }, 2))).png().toBuffer();
    const card = await analyzeVisualBytes("fixture", { model: "fixture", effort: "medium" }, reference, new AbortController().signal, true);
    assert.equal(card.paleta[0], "#3d5be8");
    const first = characterPose(direction, 0); const stop = characterPose(direction, 2); const reaction = characterPose(direction, 3); const last = characterPose(direction, 4.8);
    assert.ok(first.x < 0 && stop.x > 260); assert.equal(stop.x, reaction.x); assert.notEqual(stop.arm, reaction.arm); assert.notEqual(stop.head, reaction.head); assert.notEqual(stop.cameraX, last.cameraX); assert.ok(last.settled > .95);
    assert.ok(!characterDirection.safeParse({ ...direction, camara: { desplazamiento: 1000, acercamiento: 3 } }).success);
    const file = await renderCharacterPreview(card, direction, directory, new AbortController().signal);
    const probe = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", file], { encoding: "utf8", windowsHide: true }));
    assert.equal(Number(probe.format.duration), 5); assert.equal(probe.streams[0].width, 540); assert.equal(probe.streams[0].height, 960); assert.equal(probe.streams.length, 1);
    const output = resolve("exports/reference-character"); await mkdir(output, { recursive: true });
    await copyFile(file, join(output, "Personaje-referencia-5s.mp4")); await writeFile(join(output, "Referencia-ficticia.png"), reference);
    await writeFile(join(output, "ensayo.json"), JSON.stringify({ fixture: true, ficha: card, direccion: direction, segundos: 5, dimensiones: [540, 960], proveedores: 0, nuevoShort: false }, null, 2));
  } finally { assert.ok(resolve(directory).startsWith(resolve(tmpdir())) && directory.includes("delta-character-test-")); await rm(directory, { recursive: true, force: true }); }
});
