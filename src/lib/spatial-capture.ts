import * as THREE from "three";
import type { SpatialCapture } from "@/interfaces/spatial.interface";
import { parseSpatialPlan } from "@/server/domain/spatial-plan";
import { sky, spatialAdapter } from "./spatial-adapters";

const width = 540;
const height = 960;
const halfHeight = 5 * height / width;
const triangleLimit = 4096;

function surface() {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas no disponible");
  context.imageSmoothingEnabled = false;
  context.fillStyle = "white";
  context.textAlign = "center";
  return context;
}

function release(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.MeshStandardMaterial>();
  scene.traverse(object => {
    if (object instanceof THREE.Mesh && object.material instanceof THREE.MeshStandardMaterial) {
      geometries.add(object.geometry);
      materials.add(object.material);
    }
  });
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) {
    material.map?.dispose();
    material.dispose();
  }
  scene.clear();
  renderer.dispose();
  renderer.forceContextLoss();
  return { ...renderer.info.memory };
}

export function spatialCapture(input: unknown): SpatialCapture {
  const plan = parseSpatialPlan(input);
  const context = surface();
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(sky);
  const camera = new THREE.OrthographicCamera(-5, 5, halfHeight, -halfHeight, .1, 30);
  camera.position.z = 12;
  const light = new THREE.DirectionalLight(0xfff2db, 2);
  light.position.set(-3, 5, 4);
  scene.add(light, new THREE.HemisphereLight(0xffffff, 0xb4dfff, 1.7));
  const animate = spatialAdapter(plan, scene, camera);
  const renderer = new THREE.WebGLRenderer({ antialias: plan.style !== "lowpoly" });
  let pixel = 1;
  if (plan.style === "lowpoly") pixel = plan.pixel;
  renderer.setSize(width / pixel, height / pixel);
  let closed = false;

  function capture(second: number) {
    if (closed || !Number.isFinite(second) || second < 0 || second > plan.duration) {
      throw new RangeError("Cuadro fuera de la escena");
    }
    const { cue } = plan;
    const phase = THREE.MathUtils.clamp((second - cue.s) / (cue.e - cue.s), 0, 1);
    const gesture = Math.sin(Math.PI * phase);
    const separation = THREE.MathUtils.smoothstep(phase, 0, 1);
    animate(second / plan.duration, gesture, separation);
    renderer.render(scene, camera);
    const triangles = renderer.info.render.triangles;
    if (!triangles || triangles > triangleLimit) throw new RangeError("Geometría fuera de presupuesto");
    context.drawImage(renderer.domElement, 0, 0, width, height);
    const labels: string[] = [];
    if (plan.style === "despiece" && separation >= .5) {
      context.font = "bold 20px sans-serif";
      for (const layer of scene.children) {
        if (!layer.name) continue;
        const anchor = layer.position.clone().project(camera);
        context.fillText(layer.name, 403, (1 - anchor.y) * height / 2 + 7, 190);
        labels.push(layer.name);
      }
    }
    context.font = "bold 36px sans-serif";
    if (second >= cue.s && second < cue.e) context.fillText(cue.visible, width / 2, 875, 460);
    if (plan.style === "mapas") {
      context.font = "20px sans-serif";
      context.fillText(plan.source, width / 2, 790);
    }
    return { png: context.canvas.toDataURL().split(",")[1], triangles, labels,
      resolution: renderer.domElement.width, memory: { ...renderer.info.memory } };
  }

  return { capture, dispose() {
    closed = true;
    return release(scene, renderer);
  } };
}
