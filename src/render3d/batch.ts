// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import * as THREE from 'three';

type PlainMesh = THREE.Mesh<THREE.BufferGeometry, THREE.Material>;

/**
 * Instanced copy of every mesh under `root`. Meshes with the same geometry and material
 * become one draw call. Parts that move by themselves are left out. `root` itself can then stay hidden and serve only for picking.
 */
export function batchMeshes(root: THREE.Object3D): THREE.InstancedMesh[] {
  root.updateMatrixWorld(true);
  const sets = new Map<string, PlainMesh[]>();
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh) || node.userData.moves) return;
    const mesh = node as PlainMesh;
    const key = [
      mesh.geometry.id,
      mesh.material.id,
      mesh.castShadow,
      mesh.receiveShadow,
    ].join(':');
    const set = sets.get(key);
    if (set) set.push(mesh);
    else sets.set(key, [mesh]);
  });
  return [...sets.values()].map((set) => {
    const first = set[0]!;
    const batch = new THREE.InstancedMesh(first.geometry, first.material, set.length);
    set.forEach((mesh, index) => batch.setMatrixAt(index, mesh.matrixWorld));
    batch.castShadow = first.castShadow;
    batch.receiveShadow = first.receiveShadow;
    return batch;
  });
}

/** Remove and free the batches in `group`. Their geometry and materials are shared. */
export function clearBatches(group: THREE.Group): void {
  for (const child of [...group.children]) {
    group.remove(child);
    if (child instanceof THREE.InstancedMesh) child.dispose();
  }
}
