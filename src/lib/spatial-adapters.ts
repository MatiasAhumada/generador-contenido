import * as THREE from "three";
import { island } from "@/constants/island.constant";
import { projectIsland } from "@/server/domain/spatial-plan";
import type { SpatialPlan } from "@/types/spatial.type";

const amber = 0xffb64d;
const jade = 0x42cdb7;
export const sky = 0x10233c;

function solid(geometry: THREE.BufferGeometry, color: number) {
  return new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, flatShading: true }));
}

function peaks(scene: THREE.Scene, fog: number) {
  scene.fog = new THREE.FogExp2(sky, fog);
  const ridge = new THREE.Group();
  scene.add(ridge);
  for (const side of [-1, 0, 1]) {
    const peak = solid(new THREE.ConeGeometry(1.9, 4.8 - Math.abs(side), 6), jade);
    peak.position.set(side * 2, -Math.abs(side) * .5, Math.abs(side) * -1.4);
    ridge.add(peak);
  }
  const sun = solid(new THREE.IcosahedronGeometry(.86), amber);
  scene.add(sun);
  return (progress: number, gesture: number) => {
    ridge.rotation.y = (progress - .5) * .6;
    sun.position.set(progress * 5 - 2.5, 3.4 + gesture, -.8);
  };
}

function beacon(scene: THREE.Scene, height: number) {
  const texture = new THREE.DataTexture(new Uint8Array([
    255, 185, 80, 255, 222, 113, 52, 255, 246, 148, 46, 255, 255, 210, 98, 255,
  ]), 2, 2);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  const blocks = new THREE.Group();
  const cube = new THREE.BoxGeometry(.92, .92, .92);
  const clay = new THREE.MeshStandardMaterial({ map: texture });
  const light = solid(cube, jade);
  for (let level = 0; level < height; level++) {
    const radius = Number(level === 0 || level === height - 1);
    for (let column = -radius; column <= radius; column++) {
      for (let row = -radius; row <= radius; row++) {
        const voxel = new THREE.Mesh(cube, clay);
        voxel.position.set(column, level - height / 2, row);
        blocks.add(voxel);
      }
    }
  }
  blocks.add(light);
  scene.add(blocks);
  blocks.rotation.x = .32;
  return (progress: number, gesture: number) => {
    blocks.rotation.y = .5 + progress * Math.PI;
    light.position.y = height / 2 + gesture;
  };
}

function journey(scene: THREE.Scene, route: [number, number][]) {
  const shape = new THREE.Shape(island.coast.map(point => new THREE.Vector2(...projectIsland(point))));
  scene.add(solid(new THREE.ExtrudeGeometry(shape, { depth: .2, bevelEnabled: false }), jade));
  const points = route.map(point => new THREE.Vector3(...projectIsland(point), .35));
  const path = new THREE.CurvePath<THREE.Vector3>();
  for (const [index, point] of points.slice(1).entries()) {
    path.add(new THREE.LineCurve3(points[index], point));
  }
  for (const segment of path.curves) {
    scene.add(solid(new THREE.TubeGeometry(segment, 1, .05, 6), amber));
  }
  const pin = solid(new THREE.SphereGeometry(.18, 12, 8), 0xff634d);
  scene.add(pin);
  return (progress: number, gesture: number) => {
    pin.position.copy(path.getPoint(progress));
    pin.scale.setScalar(1 + gesture);
  };
}

function assembly(scene: THREE.Scene, camera: THREE.OrthographicCamera, parts: string[]) {
  const layers = parts.map((name, index) => {
    const layer = solid(new THREE.CylinderGeometry(1.5, 1.5, .55, 32), [jade, amber][index % 2]);
    layer.name = name;
    scene.add(layer);
    return layer;
  });
  return (progress: number, gesture: number, separation: number) => {
    camera.position.set(2 * separation, 3 - separation, 12);
    camera.lookAt(0, 0, 0);
    layers.forEach((layer, index) => {
      layer.position.set(-separation, (index - (parts.length - 1) / 2) * (.58 + separation * 1.65), 0);
      layer.rotation.y = progress * Math.PI;
      layer.material.emissive.setScalar(.25 * gesture);
    });
  };
}

export function spatialAdapter(plan: SpatialPlan, scene: THREE.Scene, camera: THREE.OrthographicCamera) {
  switch (plan.style) {
    case "lowpoly": return peaks(scene, plan.fog);
    case "minecraft": return beacon(scene, plan.height);
    case "mapas": return journey(scene, plan.route);
    case "despiece": return assembly(scene, camera, plan.parts);
  }
}
