// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
/**
 * Runs in the page `scripts/render-vehicle-batch.mjs` opens. Draws each catalog vehicle
 * of a batch with the table's own meshes, from a three-quarter view in a light studio.
 */
import * as THREE from 'three';
import { createVehicleMesh } from '../src/render3d/trainMesh';
import { VEHICLE_BATCHES } from '../src/vehicles/registry';

export interface SheetVehicle {
  id: string;
  name: string;
  role: string;
  maker: string;
  itemNumber?: string;
  productInfo: string;
  ownedQuantity: number;
  sourceItemIds: string[];
  lengthMm: number;
  widthMm: number;
  heightMm: number;
  /** PNG data URL of the render. */
  image: string;
}

const STUDIO = 0xf4f1ea;

function studio(size: number): {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
} {
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    preserveDrawingBuffer: true,
  });
  renderer.setPixelRatio(1);
  renderer.setSize(size, size);
  renderer.setClearColor(STUDIO, 1);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd8cfc0, 1.6));
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(120, 220, 160);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -120, right: 120, top: 120, bottom: -120 });
  key.shadow.camera.updateProjectionMatrix();
  const fill = new THREE.DirectionalLight(0xffffff, 0.7);
  fill.position.set(-160, 80, -60);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(2000, 2000),
    new THREE.ShadowMaterial({ opacity: 0.18 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(key, fill, floor);
  const camera = new THREE.PerspectiveCamera(26, 1, 1, 4000);
  return { renderer, scene, camera };
}

/** Front three-quarter view, with the vehicle filling most of the frame. */
function frame(camera: THREE.PerspectiveCamera, box: THREE.Box3): void {
  const centre = box.getCenter(new THREE.Vector3());
  const radius = box.getBoundingSphere(new THREE.Sphere()).radius;
  const distance = (radius * 1.15) / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2));
  const from = new THREE.Vector3(0.78, 0.42, 0.62).normalize();
  camera.position.copy(centre).addScaledVector(from, distance);
  camera.lookAt(centre);
  camera.updateProjectionMatrix();
}

async function renderBatch(batch: number, size = 900): Promise<SheetVehicle[]> {
  const vehicles = VEHICLE_BATCHES[batch] ?? [];
  const { renderer, scene, camera } = studio(size);
  const out: SheetVehicle[] = [];
  for (const vehicle of vehicles) {
    const mesh = createVehicleMesh(vehicle.id);
    if (!mesh) continue;
    // The meshes stand on the rail; lift them onto the studio floor.
    const box = new THREE.Box3().setFromObject(mesh);
    mesh.position.y -= box.min.y;
    scene.add(mesh);
    frame(camera, new THREE.Box3().setFromObject(mesh));
    renderer.render(scene, camera);
    out.push({
      id: vehicle.id,
      name: vehicle.name,
      role: vehicle.role,
      maker: vehicle.maker,
      ...(vehicle.itemNumber ? { itemNumber: vehicle.itemNumber } : {}),
      productInfo: vehicle.productInfo,
      ownedQuantity: vehicle.ownedQuantity,
      sourceItemIds: vehicle.sourceItemIds,
      lengthMm: vehicle.lengthMm,
      widthMm: vehicle.widthMm,
      heightMm: vehicle.heightMm,
      image: renderer.domElement.toDataURL('image/png'),
    });
    scene.remove(mesh);
  }
  renderer.dispose();
  return out;
}

declare global {
  interface Window {
    renderVehicleBatch?: typeof renderBatch;
  }
}

window.renderVehicleBatch = renderBatch;
document.body.dataset.ready = 'true';
