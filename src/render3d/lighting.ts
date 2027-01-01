// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import * as THREE from 'three';
import type { TableSize } from '../layout/types';

/** Add hemisphere, shadow-casting sun, and cool fill lights to `scene`. Returns the sun. */
export function addSceneLights(scene: THREE.Scene): THREE.DirectionalLight {
  const hemisphere = new THREE.HemisphereLight(0xfffaf0, 0xc9b49a, 1.9);
  const sun = new THREE.DirectionalLight(0xfff3e0, 2.3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 2.5;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.8;
  const fill = new THREE.DirectionalLight(0xdce8f5, 0.5);
  fill.position.set(-300, 240, 120);
  scene.add(hemisphere, sun, fill);
  return sun;
}

/** Aim the sun so that its shadow map covers the table and nothing more. */
export function aimSun(sun: THREE.DirectionalLight, table: TableSize): void {
  const reach = Math.hypot(table.widthMm, table.depthMm) / 2 + 60;
  sun.position
    .set(-0.5, 1, 0.42)
    .normalize()
    .multiplyScalar(reach * 2);
  const { camera } = sun.shadow;
  camera.left = camera.bottom = -reach;
  camera.right = camera.top = reach;
  camera.near = reach * 0.5;
  camera.far = reach * 3.5;
  camera.updateProjectionMatrix();
}
