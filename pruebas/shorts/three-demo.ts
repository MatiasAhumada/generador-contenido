import { spawn } from "node:child_process";
import { once } from "node:events";
import { copyFile, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve, sep } from "node:path";
import { fixtureAutomaticStory } from "@/server/pipeline/automatic-short";
import { cartoonAnimation } from "@/schemas/automatic-short.schema";
import { renderThreeClip, threeFrame } from "@/server/pipeline/three-render";

const story = fixtureAutomaticStory("Dos clientes llegan a una barbería con la misma reserva");
const characters = [
  { ...story.direccion.personajes[0], nombre: "Kiosquero", ropa: "#5743A0", accesorio: "barba" },
  { ...story.direccion.personajes[1], nombre: "Clienta", ropa: "#D88B4D", accesorio: "gorro" },
];
const scenes = [0, 1].map(index => cartoonAnimation.parse({
  ...story.direccion.escenas[index], personajes: characters, motor: "three",
  lugar: "Kiosco", objeto: "alfajor", cambio: index ? "desaparece" : "se_mueve",
  accion: index ? "La clienta mira la caja vacía; el kiosquero reacciona" : "El kiosquero entrega el último alfajor y la clienta lo recibe",
  reaccion: index ? "Ambos se sorprenden al ver la caja vacía" : "La clienta sonríe y levanta la mano",
  direccion: { ...story.direccion.escenas[index].direccion, utileria: "caja",
    escenografia: [{ elemento: "estante", lado: "izquierda" }, { elemento: "mostrador", lado: "centro" }],
    camara: index ? { plano: "detalle", movimiento: "acercar", foco: "objeto", inicio_s: .7, fin_s: 2.7, intensidad: .12, motivo: "Revelar la caja vacía" } :
      { plano: "abierto", movimiento: "fija", foco: "elenco", inicio_s: .7, fin_s: 2.7, intensidad: 0, motivo: "Mostrar el intercambio" },
  },
  elenco: story.direccion.escenas[index].elenco.slice(0, 2).map((actor, castIndex) => ({ ...actor, lado: castIndex ? "derecha" : "izquierda",
    movil: null, gesto: index ? "sorpresa" : castIndex ? "sonreir" : "mostrar" })),
}));

const temporary = await mkdtemp(join(tmpdir(), "delta-three-demo-"));
const output = resolve(".local", "alfajor-3d-6s.mp4");
try {
  if (process.argv.includes("--preview")) {
    const frame = resolve(".local", "alfajor-3d-preview.png");
    await writeFile(frame, await threeFrame(scenes[process.argv.includes("--second") ? 1 : 0], 2.8));
    console.log(frame);
  } else {
  for (const [index, scene] of scenes.entries()) {
    const report = await renderThreeClip(scene, { directory: temporary, name: `clip-${index}.mp4`, frames: 72, fps: 24,
      width: 540, height: 960, signal: new AbortController().signal });
    console.log(JSON.stringify({ escena: report.escena, pixels: report.changedPixels, camera: report.camera }));
    await writeFile(resolve(".local", `alfajor-3d-frame-${index + 1}.png`), await threeFrame(scene, 2.8));
  }
  await writeFile(join(temporary, "clips.txt"), "file 'clip-0.mp4'\nfile 'clip-1.mp4'\n");
  const ffmpeg = spawn(process.env.STUDIO_FFMPEG_BINARY || "ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", "clips.txt", "-c", "copy", "sample.mp4"], { cwd: temporary, windowsHide: true, stdio: "ignore" });
  const [code] = await once(ffmpeg, "close");
  if (code !== 0) throw new Error("No se pudo unir la muestra 3D.");
  await copyFile(join(temporary, "sample.mp4"), output);
  console.log(output);
  }
} finally {
  const target = await realpath(temporary);
  const parent = await realpath(tmpdir());
  if (!target.startsWith(parent + sep)) throw new Error("La carpeta temporal salió del área esperada.");
  await rm(target, { recursive: true, force: true });
}
